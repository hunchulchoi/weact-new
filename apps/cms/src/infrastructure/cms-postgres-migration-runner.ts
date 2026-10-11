import {createHash} from 'node:crypto';

export type CmsMigrationFile={name:string;sql:string};
export type CmsMigrationSqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount?:number|null};
export interface CmsMigrationClient{
 query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<CmsMigrationSqlResult<Row>>;
 release():void;
}
export interface CmsMigrationPool{connect():Promise<CmsMigrationClient>}

const FILE=/^\d{8}_\d{3}_[a-z0-9_]+\.sql$/;
const SCHEMA='weact_cms';
const HISTORY=`CREATE TABLE IF NOT EXISTS ${SCHEMA}.cms_schema_migrations (
 filename text PRIMARY KEY CHECK (filename ~ '^\\d{8}_\\d{3}_[a-z0-9_]+\\.sql$'),
 checksum text NOT NULL CHECK (checksum ~ '^sha256:[0-9a-f]{64}$'),
 applied_at timestamptz NOT NULL DEFAULT statement_timestamp()
)`;
function fail(message:string):never{throw new Error(message);}
function bodyOf(file:CmsMigrationFile):string{
 if(!file||typeof file!=='object'||typeof file.name!=='string'||!FILE.test(file.name)||typeof file.sql!=='string'||Buffer.byteLength(file.sql)>4*1024*1024)fail('Invalid CMS migration file');
 const lines=file.sql.replace(/\r\n/g,'\n').split('\n');
 const meaningful=lines.map((line,index)=>({line:line.trim(),index})).filter(item=>item.line!==''&&!item.line.startsWith('--'));
 if(meaningful[0]?.line.toUpperCase()!=='BEGIN;'||meaningful.at(-1)?.line.toUpperCase()!=='COMMIT;')fail('CMS migration must have a single BEGIN/COMMIT wrapper');
 const begin=meaningful[0]!.index,commit=meaningful.at(-1)!.index;
 if(meaningful.slice(1,-1).some(item=>['BEGIN;','COMMIT;'].includes(item.line.toUpperCase())))fail('CMS migration contains nested transaction control');
 const body=lines.slice(begin+1,commit).join('\n').trim();if(!body)fail('CMS migration body is empty');return body;
}
function checkedFiles(files:readonly CmsMigrationFile[]):Array<{name:string;sql:string;body:string;checksum:string}>{
 if(!Array.isArray(files)||files.length<1||files.length>500)fail('CMS migration catalog is empty or too large');
 const normalized=files.map(file=>({name:file.name,sql:file.sql,body:bodyOf(file),checksum:'sha256:'+createHash('sha256').update(file.sql,'utf8').digest('hex')})).sort((a,b)=>a.name.localeCompare(b.name,'en'));
 const names=new Set<string>();for(const file of normalized){if(names.has(file.name))fail('CMS migration catalog contains duplicate filenames');names.add(file.name);}
 return normalized;
}

/** Apply only ordered, checksum-pinned migrations to the dedicated `weact` DB. */
export async function applyCmsPostgresMigrations(pool:CmsMigrationPool,files:readonly CmsMigrationFile[]):Promise<{applied:number;skipped:number}>{
 const migrations=checkedFiles(files),client=await pool.connect();let applied=0,skipped=0;
 try{
  const database=await client.query<{database:string}>('SELECT current_database() AS database');
  if(database.rowCount!==undefined&&database.rowCount!==1||database.rows.length!==1||database.rows[0]?.database!=='weact')fail('Refusing migrations outside the dedicated weact database');
  for(const migration of migrations){
   await client.query('BEGIN');
   try{
    await client.query("SELECT pg_advisory_xact_lock(hashtext('weact_cms.cms_schema_migrations'))");
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
    await client.query(HISTORY);
    const prior=await client.query<{checksum:string}>('SELECT checksum FROM weact_cms.cms_schema_migrations WHERE filename=$1',[migration.name]);
    if(prior.rows.length>1)fail('Invalid CMS migration history');
    if(prior.rows.length===1){
     if(prior.rows[0]?.checksum!==migration.checksum)fail('CMS migration checksum mismatch');
     await client.query('COMMIT');skipped++;continue;
    }
    await client.query(migration.body);
    await client.query('INSERT INTO weact_cms.cms_schema_migrations(filename,checksum) VALUES ($1,$2)',[migration.name,migration.checksum]);
    await client.query('COMMIT');applied++;
   }catch(error){try{await client.query('ROLLBACK');}catch{/* Preserve the failed migration result. */}throw error instanceof Error&&error.message==='CMS migration checksum mismatch'?error:new Error('CMS migration failed');}
  }
  return {applied,skipped};
 }finally{client.release();}
}
