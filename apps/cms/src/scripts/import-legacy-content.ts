import {lstat,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {PostgresLegacyContentCatalog,parseLegacyContentBatch} from '../infrastructure/postgres-legacy-content-catalog';
import {parseCmsPostgresConfig} from '../infrastructure/postgres-runtime';

const MAX_IMPORT_BYTES=32*1024*1024;
type ImportPool={connect:()=>Promise<unknown>;end:()=>Promise<void>};
type ImportOptions={file:string;env?:NodeJS.ProcessEnv|Record<string,string|undefined>;openPool?:(connectionString:string)=>ImportPool};

function batchFromText(raw:string):unknown{
 try{return JSON.parse(raw) as unknown;}catch{
  const lines=raw.replace(/\r\n/g,'\n').split('\n').filter(line=>line.length>0);
  if(lines.length!==2)throw new Error('Legacy content import file is invalid');
  let report:unknown,batch:unknown;
  try{report=JSON.parse(lines[0]!) as unknown;batch=JSON.parse(lines[1]!) as unknown;}catch{throw new Error('Legacy content import file is invalid');}
  if(!report||typeof report!=='object'||Array.isArray(report))throw new Error('Legacy content import file is invalid');
  const value=report as Record<string,unknown>;
  if(value.type!=='validation_report'||typeof value.mapped_records!=='number'||!Number.isSafeInteger(value.mapped_records)||value.mapped_records<1)throw new Error('Legacy content import report is invalid');
  const parsed=parseLegacyContentBatch(batch);
  if(value.mapped_records!==parsed.records.length||value.collection_records!==parsed.records.length||value.identity_records!==parsed.records.length)throw new Error('Legacy content import report does not match its batch');
  return batch;
 }
}

/** Imports only an offline preflight JSON batch into the dedicated, TLS-verified Stage database. */
export async function runLegacyContentImport(options:ImportOptions):Promise<{inserted:number;replayed:number;records:number}>{
 let inputBytes:Buffer;
 try{
  const info=await lstat(options.file);
  if(info.isSymbolicLink()||!info.isFile()||info.size<1||info.size>MAX_IMPORT_BYTES)throw new Error();
  inputBytes=await readFile(options.file);
 }catch{throw new Error('Legacy content import file is unavailable or outside size limits');}
 let raw:string;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(inputBytes);}catch{throw new Error('Legacy content import file must be UTF-8');}
 const batchInput=batchFromText(raw),parsed=parseLegacyContentBatch(batchInput);
 const config=parseCmsPostgresConfig(options.env??process.env);
 const open=options.openPool??((connectionString:string)=>new Pool({connectionString}) as unknown as ImportPool);
 const pool=open(config.connectionString);
 try{
  const result=await new PostgresLegacyContentCatalog(pool as never).import(batchInput);
  return {...result,records:parsed.records.length};
 }finally{await pool.end();}
}

async function cli():Promise<void>{
 const args=process.argv.slice(2);
 if(args.length!==1){process.stderr.write('Usage: npm run import:legacy-content -- <preflight-batch.json>\n');process.exitCode=2;return;}
 try{process.stdout.write(JSON.stringify(await runLegacyContentImport({file:args[0]!}))+'\n');}
 catch{process.stderr.write('Legacy content import failed; verify the offline batch, PostgreSQL URL and migration state.\n');process.exitCode=1;}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)void cli();
