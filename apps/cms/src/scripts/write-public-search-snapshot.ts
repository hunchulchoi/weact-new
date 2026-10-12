import {createCmsPostgresRuntime} from '../infrastructure/postgres-runtime';
import {OpenSearchPublicIndexWriter} from '../server/opensearch-public-index-writer';
import {PostgresPublicSearchIndexSource} from '../server/postgres-public-search-index-source';

async function main():Promise<void>{
 const runtime=createCmsPostgresRuntime();
 try{
  const documents=await new PostgresPublicSearchIndexSource(runtime.pool).snapshot(),index=OpenSearchPublicIndexWriter.snapshotIndexName(documents);
  const result=await new OpenSearchPublicIndexWriter().writeSnapshot(index,documents);
  process.stdout.write(JSON.stringify({status:'written',...result})+'\n');
 }finally{await runtime.close();}
}
if(process.argv.length!==2){process.stderr.write('Usage: npm run search:index-snapshot\n');process.exitCode=2;}
else void main().catch(()=>{process.stderr.write('Public search snapshot failed; verify the approved concrete generation index and Stage service connectivity.\n');process.exitCode=1;});
