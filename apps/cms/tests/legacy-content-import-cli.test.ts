import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {runLegacyContentImport} from '@/scripts/import-legacy-content';
import {legacyContentProjectionDigest,parseLegacyContentBatch} from '@/infrastructure/postgres-legacy-content-catalog';

const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
const batch={version:1,records:[{publicId:id,sourcePostId:812,sourceUrl:'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19',slug:'hope',kind:'story',category:'press',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-08-02T00:00:00+09:00',modifiedAt:'2026-10-08T22:21:20.314596+00:00',title:'기사',summary:'요약',bodyHtml:'<p>원문</p>',mediaReferences:[]}]};
const dbUrl='postgresql://weact_cms:secret@stage-postgres.devfor.link/weact?sslmode=verify-full';
let directory:string;
afterEach(async()=>{if(directory)await rm(directory,{recursive:true,force:true});});

describe('WP-free legacy content import command',()=>{
 it('validates the offline batch and verified Stage database URL before opening PostgreSQL',async()=>{
  directory=await mkdtemp(join(tmpdir(),'weact-cms-import-'));
  const file=join(directory,'preflight.jsonl');
  const report={type:'validation_report',collection_records:1,identity_records:1,mapped_records:1,categories:{press:1}};
  await writeFile(file,JSON.stringify(report)+'\n'+JSON.stringify(batch)+'\n');
  const projection=legacyContentProjectionDigest(parseLegacyContentBatch(batch).records[0]!);
  const query=vi.fn(async(sql:string)=>({rows:sql.includes('RETURNING')?[{content_id:id,projection_sha256:projection}]:[],rowCount:1}));
  const client={query,release:vi.fn()},pool={connect:vi.fn(async()=>client),end:vi.fn(async()=>{})},open=vi.fn(()=>pool);
  await expect(runLegacyContentImport({file,env:{WEACT_CMS_DATABASE_URL:dbUrl},openPool:open})).resolves.toEqual({inserted:1,replayed:0,records:1});
  expect(open).toHaveBeenCalledWith(dbUrl);
  expect(query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','COMMIT']);
  expect(pool.end).toHaveBeenCalledOnce();
 });

 it('rejects local or unverified PostgreSQL endpoints without connecting',async()=>{
  directory=await mkdtemp(join(tmpdir(),'weact-cms-import-'));
  const file=join(directory,'batch.json');await writeFile(file,JSON.stringify(batch));
  const open=vi.fn();
  await expect(runLegacyContentImport({file,env:{WEACT_CMS_DATABASE_URL:'postgresql://weact_cms:secret@127.0.0.1/weact?sslmode=disable'},openPool:open})).rejects.toThrow();
  expect(open).not.toHaveBeenCalled();
 });

 it('rejects malformed offline data before connecting',async()=>{
  directory=await mkdtemp(join(tmpdir(),'weact-cms-import-'));
  const file=join(directory,'batch.json');await writeFile(file,JSON.stringify({version:1,records:[{...batch.records[0],publicId:'wp:812'}]}));
  const open=vi.fn();
  await expect(runLegacyContentImport({file,env:{WEACT_CMS_DATABASE_URL:dbUrl},openPool:open})).rejects.toThrow();
  expect(open).not.toHaveBeenCalled();
 });
});
