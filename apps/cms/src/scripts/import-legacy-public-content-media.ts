import {lstat,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import {parseLegacyContentMediaBatch,PostgresLegacyContentMediaImporter} from '../infrastructure/postgres-legacy-content-media';
import {parseCmsPostgresConfig} from '../infrastructure/postgres-runtime';

const MAX_IMPORT_BYTES=32*1024*1024;
type ImportPool={connect:()=>Promise<unknown>;end:()=>Promise<void>};
type Options={file:string;env?:NodeJS.ProcessEnv|Record<string,string|undefined>;openPool?:(connectionString:string)=>ImportPool};

/** Imports a reviewed offline media mapping manifest into the isolated public media read model. */
export async function runLegacyPublicContentMediaImport(options:Options):Promise<{inserted:number;replayed:number;published:number;records:number}>{
 let bytes:Buffer;
 try{const info=await lstat(options.file);if(info.isSymbolicLink()||!info.isFile()||info.size<1||info.size>MAX_IMPORT_BYTES)throw new Error();bytes=await readFile(options.file);}catch{throw new Error('Legacy public media manifest is unavailable or outside size limits');}
 let input:unknown;try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as unknown;}catch{throw new Error('Legacy public media manifest must be strict UTF-8 JSON');}
 parseLegacyContentMediaBatch(input);
 const config=parseCmsPostgresConfig(options.env??process.env);
 const open=options.openPool??((connectionString:string)=>new Pool({connectionString}) as unknown as ImportPool);
 const pool=open(config.connectionString);
 try{const result=await new PostgresLegacyContentMediaImporter(pool as never).import(input);return {inserted:result.inserted,replayed:result.replayed,published:result.published,records:result.total};}finally{await pool.end();}
}

async function cli():Promise<void>{
 const args=process.argv.slice(2);
 if(args.length!==1){process.stderr.write('Usage: npm run import:legacy-public-media -- <reviewed-media-manifest.json>\n');process.exitCode=2;return;}
 try{process.stdout.write(JSON.stringify(await runLegacyPublicContentMediaImport({file:args[0]!}))+'\n');}
 catch{process.stderr.write('Legacy public media import failed; verify the reviewed manifest, PostgreSQL URL and migration state.\n');process.exitCode=1;}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)void cli();
