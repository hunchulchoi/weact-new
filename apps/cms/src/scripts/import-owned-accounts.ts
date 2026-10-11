import {lstat,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {createHash} from 'node:crypto';
import {cmsSourceJson,CMS_SOURCE_JSON_MAX_BYTES} from '../server/cms-source-json';
import {PostgresOwnedAccountImporter,parseOwnedAccountImportBatch} from '../infrastructure/postgres-owned-account-importer';
import {parseCmsPostgresConfig} from '../infrastructure/postgres-runtime';

const MAX_ACCOUNT_IMPORT_BYTES=CMS_SOURCE_JSON_MAX_BYTES;
type ImportPool={connect:()=>Promise<unknown>;end:()=>Promise<void>};
type ImportOptions={file:string;reviewDigest:string;env?:NodeJS.ProcessEnv|Record<string,string|undefined>;openPool?:(connectionString:string)=>ImportPool};

/** Password hashes and explicit permission exports must be a private offline file. */
export async function runOwnedAccountImport(options:ImportOptions):Promise<{inserted:number;replayed:number;records:number}>{
 if(typeof options.reviewDigest!=='string'||options.reviewDigest.length!==71||!/^sha256:[a-f0-9]{64}$/.test(options.reviewDigest))throw new Error('Account import requires an exact reviewed manifest digest');
 let bytes:Buffer;
 try{
  const info=await lstat(options.file);
  if(info.isSymbolicLink()||!info.isFile()||info.size<1||info.size>MAX_ACCOUNT_IMPORT_BYTES||(info.mode&0o077)!==0)throw new Error();
  bytes=await readFile(options.file);
 }catch{throw new Error('Account import file must be a private regular file within size limits');}
 if(bytes.length<1||bytes.length>MAX_ACCOUNT_IMPORT_BYTES)throw new Error('Account import file is outside size limits');
 if('sha256:'+createHash('sha256').update(bytes).digest('hex')!==options.reviewDigest)throw new Error('Account import manifest does not match its review');
 let value:unknown;try{value=cmsSourceJson(new Uint8Array(bytes));}catch{throw new Error('Account import file must be unambiguous UTF-8 JSON');}
 const batch=parseOwnedAccountImportBatch(value),config=parseCmsPostgresConfig(options.env??process.env);
 const open=options.openPool??((connectionString:string)=>new Pool({connectionString}) as unknown as ImportPool),pool=open(config.connectionString);
 try{const result=await new PostgresOwnedAccountImporter(pool as never).import(value);return {...result,records:batch.records.length};}
 finally{await pool.end();}
}

async function cli():Promise<void>{
 const args=process.argv.slice(2);
 if(args.length!==3||args[1]!=='--review'){process.stderr.write('Usage: npm run import:accounts -- <private-account-batch.json> --review sha256:<reviewed-file-sha>\n');process.exitCode=2;return;}
 try{process.stdout.write(JSON.stringify(await runOwnedAccountImport({file:args[0]!,reviewDigest:args[2]!}))+'\n');}
 catch{process.stderr.write('Account import failed; verify the private export, PostgreSQL URL and migration state.\n');process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)void cli();
