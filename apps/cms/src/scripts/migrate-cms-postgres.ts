import {readdir,readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {parseCmsPostgresConfig} from '../infrastructure/postgres-config';
import {applyCmsPostgresMigrations,type CmsMigrationPool} from '../infrastructure/cms-postgres-migration-runner';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../../../../db/migrations');
export async function runCmsPostgresMigrations(options:{directory?:string;env?:NodeJS.ProcessEnv|Record<string,string|undefined>;openPool?:(connectionString:string)=>CmsMigrationPool}={}):Promise<{applied:number;skipped:number}>{
 const entries=await readdir(options.directory??ROOT,{withFileTypes:true});
 const files=await Promise.all(entries.filter(entry=>entry.isFile()&&/^\d{8}_\d{3}_[a-z0-9_]+\.sql$/.test(entry.name)).sort((a,b)=>a.name.localeCompare(b.name,'en')).map(async entry=>({name:entry.name,sql:await readFile(resolve(options.directory??ROOT,entry.name),'utf8')})));
 const config=parseCmsPostgresConfig(options.env??process.env),open=options.openPool??((connectionString:string)=>new Pool({connectionString}) as unknown as CmsMigrationPool),pool=open(config.connectionString);
 try{return await applyCmsPostgresMigrations(pool,files);}finally{await (pool as CmsMigrationPool&{end?:()=>Promise<void>}).end?.();}
}

async function cli():Promise<void>{
 if(process.argv.length!==2){process.stderr.write('Usage: npm run db:migrate\n');process.exitCode=2;return;}
 try{process.stdout.write(JSON.stringify(await runCmsPostgresMigrations())+'\n');}
 catch{process.stderr.write('CMS schema migration failed; verify the approved PostgreSQL URL, TLS and migration history.\n');process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)void cli();
