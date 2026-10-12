import {describe,it,expect,vi} from 'vitest';
import {PostgresAnimalManagementRepository} from '../src/infrastructure/postgres-animal-management-repository';
import {EMPTY_ANIMAL_FILTERS} from '../src/contracts/domain-animals';

const id='b35ce31e-6228-5387-9984-697c51cd7293';
const row={id,version:3,name:'나무',species:'dog',sex:'female',protection:'in_care',adoption:'available',application:'open',publication:'published',isPublic:true,publicTab:'available',updatedAt:'2026-10-10T01:02:03.123456Z',canEdit:false,notes:{breed:null,size:null,birthDate:null,rescueDate:null,rescueLocation:null,rescueProject:null,health:'건강 메모',personality:null,care:null,rescueBackground:null}};
const client=(query:ReturnType<typeof vi.fn>)=>({query,release:vi.fn()});

describe('PostgresAnimalManagementRepository',()=>{
 it('summarizes the animal read model and reports its latest source row change',async()=>{
  const query=vi.fn(async(sql:string)=>sql.startsWith('SELECT')?{rows:[{total:'7',in_care:'5',adopted:'2',under_review:'1',recruiting:'3',latest_modified_at:'2026-10-11T08:20:00Z'}],rowCount:1}:{rows:[],rowCount:1});
  const repo=new PostgresAnimalManagementRepository({connect:async()=>client(query)} as never);
  await expect(repo.dashboardSummary()).resolves.toEqual({status:'ready',counts:{total:7,inCare:5,adopted:2,underReview:1,recruiting:3},latestModifiedAt:'2026-10-11T08:20:00Z'});
  const aggregate=String(query.mock.calls.find(([sql])=>String(sql).startsWith('SELECT'))?.[0]);
  expect(aggregate).toContain('FROM weact_cms.cms_legacy_public_animals');
  expect(aggregate).toContain('max(modified_at)');
  expect(query.mock.calls.map(([sql])=>String(sql).trim())).toEqual(['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',"SET LOCAL statement_timeout = '2000ms'",expect.stringContaining('SELECT'),'COMMIT']);
 });
 it('distinguishes an empty unimported source from real zero counts',async()=>{
  const query=vi.fn(async(sql:string)=>sql.startsWith('SELECT')?{rows:[{total:'0',in_care:'0',adopted:'0',under_review:'0',recruiting:'0',latest_modified_at:null}],rowCount:1}:{rows:[],rowCount:1});
  const repo=new PostgresAnimalManagementRepository({connect:async()=>client(query)} as never);
  await expect(repo.dashboardSummary()).resolves.toEqual({status:'not_imported'});
 });
 it('fails closed on malformed aggregate values and releases the read-only transaction',async()=>{
  const release=vi.fn(),query=vi.fn(async(sql:string)=>sql.startsWith('SELECT')?{rows:[{total:'0',in_care:'1',adopted:'0',under_review:'0',recruiting:'0',latest_modified_at:null}],rowCount:1}:{rows:[],rowCount:1});
  const repo=new PostgresAnimalManagementRepository({connect:async()=>({query,release})} as never);
  await expect(repo.dashboardSummary()).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');expect(release).toHaveBeenCalledOnce();
 });
 it('lists filtered animal records from the native UUID table without changing canonical IDs',async()=>{
  const query=vi.fn(async(sql:string,_values:readonly unknown[]=[]):Promise<{rows:Record<string,unknown>[];rowCount:number}>=>{
   if(sql.startsWith('SELECT count(*)'))return {rows:[{total:'1'}],rowCount:1};
   if(sql.includes('public_id::text AS id'))return {rows:[row],rowCount:1};
   return {rows:[],rowCount:0};
  });
  const repo=new PostgresAnimalManagementRepository({connect:async()=>client(query)} as never);
  await expect(repo.list({...EMPTY_ANIMAL_FILTERS,q:'나무',offset:24,protection:'in_care'})).resolves.toEqual({total:1,items:[row]});
  const pageCall=query.mock.calls.find(([sql])=>String(sql).includes('public_id::text AS id'))!;
  expect(pageCall[0]).toContain('FROM weact_cms.cms_legacy_public_animals');
  expect(pageCall[0]).toContain('public_id::text AS id');
  expect(pageCall[0]).toContain('LIMIT 24 OFFSET $');
  expect(pageCall[1]).toEqual(['%나무%','in_care',null,null,null,null,24]);
 });

 it('reads a single full animal detail using the stable UUID',async()=>{
  const query=vi.fn().mockResolvedValue({rows:[row],rowCount:1});
  const repo=new PostgresAnimalManagementRepository({connect:async()=>client(query)} as never);
  await expect(repo.detail(id)).resolves.toEqual(row);
  expect(query.mock.calls[1]?.[0]).toContain('WHERE public_id=$1::uuid');
  expect(query.mock.calls[1]?.[1]).toEqual([id]);
 });

 it('applies a version-checked name update and records the actor and mutation receipt in one transaction',async()=>{
  const changed={...row,version:4,name:'새 이름'};
  const query=vi.fn(async(sql:string,values:readonly unknown[]=[])=>{
   if(sql.includes('cms_owned_animal_mutation_receipts')&&sql.startsWith('SELECT'))return {rows:[],rowCount:0};
   if(sql.includes('SELECT')&&sql.includes('FOR UPDATE'))return {rows:[row],rowCount:1};
   if(sql.startsWith('UPDATE weact_cms.cms_legacy_public_animals'))return {rows:[changed],rowCount:1};
   if(sql.startsWith('INSERT INTO weact_cms.cms_owned_animal_mutation_receipts'))return {rows:[{mutation_id:values[1]}],rowCount:1};
   return {rows:[],rowCount:1};
  });
  const repo=new PostgresAnimalManagementRepository({connect:async()=>client(query)} as never);
  await expect(repo.saveName({actorId:'weact:staff-17',id,version:3,name:'새 이름',mutationId:'12345678-1234-4234-8234-123456789abc'})).resolves.toEqual(changed);
  expect(query.mock.calls.map(([sql])=>String(sql).trim().split(/\s+/)[0])).toEqual(['BEGIN','SET','SELECT','SELECT','UPDATE','INSERT','COMMIT']);
  expect(query.mock.calls[4]?.[0]).toContain('WHERE public_id=$1::uuid AND version=$2');
  expect(query.mock.calls[4]?.[1]).toEqual([id,3,'weact:staff-17','새 이름']);
 });

 it('rolls back a stale state transition before issuing any update',async()=>{
  const query=vi.fn(async(sql:string)=>sql.includes('FOR UPDATE')?{rows:[row],rowCount:1}:{rows:[],rowCount:0});
  const repo=new PostgresAnimalManagementRepository({connect:async()=>client(query)} as never);
  await expect(repo.saveState({actorId:'weact:staff-17',id,mutation:{version:2,axis:'adoption',value:'adopted',reason:'입양 완료',mutationId:'12345678-1234-4234-8234-123456789abc'}})).rejects.toMatchObject({code:'CONFLICT'});
  expect(query.mock.calls.some(([sql])=>String(sql).trimStart().startsWith('UPDATE '))).toBe(false);
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
 });
});
