import {readdir,readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {parseCmsPostgresConfig} from '../infrastructure/postgres-config';
import {applyCmsPostgresMigrations,type CmsMigrationPool} from '../infrastructure/cms-postgres-migration-runner';

const CURRENT_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : typeof import.meta !== 'undefined' && import.meta.url
      ? dirname(fileURLToPath(import.meta.url))
      : process.cwd();
const ROOT = resolve(CURRENT_DIR, '../../../../db/migrations');

export async function runCmsPostgresMigrations(options:{directory?:string;env?:NodeJS.ProcessEnv|Record<string,string|undefined>;openPool?:(connectionString:string)=>CmsMigrationPool}={}):Promise<{applied:number;skipped:number}>{
 const entries=await readdir(options.directory??ROOT,{withFileTypes:true});
 const files=await Promise.all(entries.filter(entry=>entry.isFile()&&/^\d{8}_\d{3}_[a-z0-9_]+\.sql$/.test(entry.name)).sort((a,b)=>a.name.localeCompare(b.name,'en')).map(async entry=>({name:entry.name,sql:await readFile(resolve(options.directory??ROOT,entry.name),'utf8')})));
 const config=parseCmsPostgresConfig(options.env??process.env),open=options.openPool??((connectionString:string)=>new Pool({connectionString}) as unknown as CmsMigrationPool),pool=open(config.connectionString);
 try{return await applyCmsPostgresMigrations(pool,files);}finally{await (pool as CmsMigrationPool&{end?:()=>Promise<void>}).end?.();}
}

async function cli():Promise<void>{
 const dir = process.argv[2];
 try{process.stdout.write(JSON.stringify(await runCmsPostgresMigrations(dir ? { directory: dir } : {}))+'\n');}
 catch(error){
  const msg = error instanceof Error ? error.message : String(error);
  process.stderr.write(`CMS schema migration failed: ${msg}\n`);
  process.exitCode=1;
 }
}

const isMain =
  Boolean(process.argv[1]) &&
  (typeof require !== 'undefined' && require.main === module ||
    (typeof import.meta !== 'undefined' && import.meta.url && import.meta.url === pathToFileURL(process.argv[1]!).href));

if (isMain) void cli();
