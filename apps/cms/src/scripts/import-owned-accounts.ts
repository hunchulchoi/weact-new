import {lstat,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {PostgresOwnedAccountImporter,parseOwnedAccountImportBatch} from '../infrastructure/postgres-owned-account-importer';
import {parseCmsPostgresConfig} from '../infrastructure/postgres-runtime';

const MAX_ACCOUNT_IMPORT_BYTES=16*1024*1024;
type ImportPool={connect:()=>Promise<unknown>;end:()=>Promise<void>};
type ImportOptions={file:string;env?:NodeJS.ProcessEnv|Record<string,string|undefined>;openPool?:(connectionString:string)=>ImportPool};

/** Password hashes and explicit permission exports must be a private offline file. */
export async function runOwnedAccountImport(options:ImportOptions):Promise<{inserted:number;replayed:number;records:number}>{
 let bytes:Buffer;
 try{
  const info=await lstat(options.file);
  if(info.isSymbolicLink()||!info.isFile()||info.size<1||info.size>MAX_ACCOUNT_IMPORT_BYTES||(info.mode&0o077)!==0)throw new Error();
  bytes=await readFile(options.file);
 }catch{throw new Error('Account import file must be a private regular file within size limits');}
 if(bytes.length<1||bytes.length>MAX_ACCOUNT_IMPORT_BYTES)throw new Error('Account import file is outside size limits');
 let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as unknown;}catch{throw new Error('Account import file must be UTF-8 JSON');}
 const batch=parseOwnedAccountImportBatch(value),config=parseCmsPostgresConfig(options.env??process.env);
 const open=options.openPool??((connectionString:string)=>new Pool({connectionString}) as unknown as ImportPool),pool=open(config.connectionString);
 try{const result=await new PostgresOwnedAccountImporter(pool as never).import(value);return {...result,records:batch.records.length};}
 finally{await pool.end();}
}

async function cli():Promise<void>{
 const args=process.argv.slice(2);
 if(args.length!==1){process.stderr.write('Usage: npm run import:accounts -- <private-account-batch.json>\n');process.exitCode=2;return;}
 try{process.stdout.write(JSON.stringify(await runOwnedAccountImport({file:args[0]!}))+'\n');}
 catch{process.stderr.write('Account import failed; verify the private export, PostgreSQL URL and migration state.\n');process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)void cli();
