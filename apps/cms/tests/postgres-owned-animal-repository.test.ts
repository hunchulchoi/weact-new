import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';import {resolve} from 'node:path';
import {PostgresOwnedAnimalRepository} from '../src/infrastructure/postgres-owned-animal-repository';
import {OwnedAnimalService} from '../src/application/owned-animal-service';
const actor='weact:staff-17',id='e1421946-9047-4c01-b648-994433365967',stamp='2026-10-11T00:00:00Z';
const input={id:null,version:null,mutationId:id,name:'나무',species:'dog' as const,description:'구조 후 임시 보호 중'};
const saved={id,version:1,name:'나무',species:'dog',description:'구조 후 임시 보호 중',publication:'draft',updatedAt:stamp};
function pool(responder:(sql:string,values:readonly unknown[])=>Record<string,unknown>[]){const calls:string[]=[];const client={query:vi.fn(async(sql:string,values:readonly unknown[]=[])=>{calls.push(sql);const result=responder(sql,values);return {rows:result,rowCount:result.length};}),release:vi.fn()};return {pool:{connect:async()=>client},client,calls};}
describe('PostgresOwnedAnimalRepository',()=>{
 it('accepts PostgreSQL bigint strings through the list, detail, registration and edit service contracts',async()=>{
  const h=pool(sql=>sql.includes('UPDATE weact_cms.cms_owned_animals')?[{...saved,version:'2',name:'나무 수정'}]:sql.includes('INSERT')||sql.includes('SELECT id::text')?[{...saved,version:'1'}]:[]);
  const repository=new PostgresOwnedAnimalRepository(h.pool),service=new OwnedAnimalService({repository,sessions:{resolve:async()=>({actorId:actor,sessionId:'session',identityVersion:'sha256:'+'a'.repeat(64),expiresAt:Date.parse(stamp)+1000})},access:{resolve:async()=>({actorId:actor,resource:'animals',view:true,fullRead:false,create:true,edit:true,delete:false,publish:false})},now:()=>Date.parse(stamp)});
  await expect(service.list('token')).resolves.toMatchObject({items:[saved]});
  await expect(service.detail('token',id)).resolves.toEqual(saved);
  await expect(service.save('token',input)).resolves.toEqual(saved);
  await expect(service.save('token',{...input,id,version:1,name:'나무 수정'})).resolves.toEqual({...saved,version:2,name:'나무 수정'});
 });
 it('lists author-owned private profiles only, with bounded deterministic query',async()=>{const h=pool(sql=>sql.includes('SELECT id::text')?[saved]:[]);await expect(new PostgresOwnedAnimalRepository(h.pool).list(actor)).resolves.toEqual([saved]);expect(h.client.query.mock.calls[2]?.[0]).toContain('WHERE author_id=$1');expect(h.client.query.mock.calls[2]?.[1]).toEqual([actor]);expect(h.client.query.mock.calls[2]?.[0]).toContain('LIMIT 101');});
 it('returns details only when the current actor owns the row',async()=>{const h=pool(sql=>sql.includes('SELECT id::text')?[saved]:[]);await expect(new PostgresOwnedAnimalRepository(h.pool).detail(actor,id)).resolves.toEqual(saved);const call=h.client.query.mock.calls.find(([sql])=>sql.includes('SELECT id::text'))!;expect(call[0]).toContain('id=$1::uuid AND author_id=$2');expect(call[1]).toEqual([id,actor]);});
 it('creates only private drafts tied to current actor identity',async()=>{const h=pool(sql=>sql.includes('INSERT')?[saved]:[]);await expect(new PostgresOwnedAnimalRepository(h.pool).save(actor,input,stamp)).resolves.toEqual(saved);const call=h.client.query.mock.calls.find(([sql])=>sql.includes('INSERT'))!;expect(call[0]).toContain("VALUES($1::uuid,1,$2,$3,$4,$7,$8::jsonb,'draft',$5,$5");expect(call[1]).toEqual([id,input.name,input.species,input.description,actor,stamp,null,'[]']);});
 it('uses owner-scoped compare-and-swap and cannot update another actor row',async()=>{const h=pool(sql=>sql.includes('UPDATE')?[]:[]);await expect(new PostgresOwnedAnimalRepository(h.pool).save(actor,{...input,id,version:1},stamp)).rejects.toMatchObject({code:'NOT_FOUND'});const call=h.client.query.mock.calls.find(([sql])=>sql.includes('UPDATE'))!;expect(call[0]).toContain('WHERE id=$1::uuid AND version=$2 AND author_id=$3');expect(call[1]?.slice(0,3)).toEqual([id,1,actor]);expect(h.client.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');});
 it('defines additive private schema with no public publish state',()=>{const sql=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_010_owned_animals.sql'),'utf8');expect(sql).toContain('CREATE TABLE weact_cms.cms_owned_animals');expect(sql).toContain('author_id text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT');expect(sql).toContain("publication text NOT NULL DEFAULT 'draft' CHECK (publication = 'draft')");expect(sql).not.toMatch(/DROP |DELETE FROM|UPDATE |GRANT |CREATE ROLE|'published'/i);});
});
