import {createCmsPostgresRuntime} from '../infrastructure/postgres-runtime';
import {OpenSearchPublicIndexWriter} from '../server/opensearch-public-index-writer';
import {PostgresPublicSearchIndexSource} from '../server/postgres-public-search-index-source';
import {PublicSearchIndexOutboxWorker} from '../server/public-search-index-outbox';

async function main():Promise<void>{
 const index=process.env.WEACT_CMS_SEARCH_INDEX??'';
 if(!/^weact-cms-search-[a-f0-9]{64}$/.test(index))throw new Error('Invalid search index target');
 const raw=process.env.WEACT_CMS_SEARCH_OUTBOX_BATCH??'25';if(!/^(?:[1-9]|[1-9][0-9]|100)$/.test(raw))throw new Error('Invalid search outbox batch size');
 const runtime=createCmsPostgresRuntime();
 try{
  const worker=new PublicSearchIndexOutboxWorker(runtime.pool,new PostgresPublicSearchIndexSource(runtime.pool),new OpenSearchPublicIndexWriter(),index);
  process.stdout.write(JSON.stringify({status:'drained',...await worker.drain(Number(raw))})+'\n');
 }finally{await runtime.close();}
}
if(process.argv.length!==2){process.stderr.write('Usage: npm run search:index-drain\n');process.exitCode=2;}
else void main().catch(()=>{process.stderr.write('Public search outbox drain failed; check the approved index generation and retry later.\n');process.exitCode=1;});
