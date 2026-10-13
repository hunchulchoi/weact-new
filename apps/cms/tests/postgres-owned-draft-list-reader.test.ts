import {describe,expect,it,vi} from 'vitest';
import {PostgresOwnedDraftListReader} from '../src/infrastructure/postgres-owned-draft-list-reader';

const recent='f2b0c801-5708-4e0d-a242-5ac30103f760';
const row=(id:string,status:'draft'|'published'|'revoked'|'scheduled'='draft')=>({id,resource:'stories.rescue',version:3,title:'구조 기록',updated_at:'2026-10-10T01:00:00Z',status});
const item=(id:string,status:'draft'|'published'|'revoked'|'scheduled'='draft')=>({id,resource:'stories.rescue',version:3,title:'구조 기록',updatedAt:'2026-10-10T01:00:00Z',status});
describe('PostgresOwnedDraftListReader',()=>{
 it('selects only bounded metadata for the exact actor and derives current published status',async()=>{
  const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[row(recent,'published'),row('11111111-1111-4111-8111-111111111111'),row('22222222-2222-4222-8222-222222222222')],rowCount:3}));
  const reader=new PostgresOwnedDraftListReader({query});
  await expect(reader.listOwned('actor-17',2)).resolves.toEqual({items:[item(recent,'published'),item('11111111-1111-4111-8111-111111111111')],hasMore:true});
  const [sql,values]=query.mock.calls[0]!;
  expect(sql).toMatch(/WHERE d\.author_id = \$1 COLLATE "C" AND d\.source = 'next' AND d\.status = 'draft'/);
  expect(sql).toMatch(/LEFT JOIN weact_cms\.cms_owned_publications/);
  expect(sql).toMatch(/ORDER BY d\.updated_at DESC, d\.id DESC LIMIT \$2/);
  const selected=sql.split(/\bFROM\b/i,1)[0]!;
  expect(selected).not.toMatch(/\b(body|document|revision|author_id)\b/i);
  expect(values).toEqual(['actor-17',3]);
 });
 it('rejects invalid owner/page inputs and malformed metadata rather than leaking a partial list',async()=>{
  const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[{...row(recent),body:'private body'}],rowCount:1}));
  const reader=new PostgresOwnedDraftListReader({query});
  await expect(reader.listOwned('',10)).rejects.toThrow();
  await expect(reader.listOwned('actor-17',51)).rejects.toThrow();
  await expect(reader.listOwned('actor-17',10)).rejects.toThrow();
  expect(query).toHaveBeenCalledOnce();
 });
 it('maps empty and exact-limit results without reporting an extra page',async()=>{
  const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[row(recent)],rowCount:1}));
  const reader=new PostgresOwnedDraftListReader({query});
  await expect(reader.listOwned('actor-17',1)).resolves.toEqual({items:[item(recent)],hasMore:false});
 });
 it('preserves revoked publication state so the UI cannot offer an impossible re-publish',async()=>{
  const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[row(recent,'revoked')],rowCount:1}));
  const reader=new PostgresOwnedDraftListReader({query});
  await expect(reader.listOwned('actor-17',10)).resolves.toEqual({items:[item(recent,'revoked')],hasMore:false});
  expect(query.mock.calls[0]![0]).toMatch(/p\.status = 'revoked'/);expect(query.mock.calls[0]![0]).not.toContain("ON p.content_id = d.id AND p.status = 'published'");expect(query.mock.calls[0]![0]).toContain('d.deleted_at IS NULL');
 });
 it('preserves future publication status without exposing it as public',async()=>{
  const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[row(recent,'scheduled')],rowCount:1}));
  const reader=new PostgresOwnedDraftListReader({query});
  await expect(reader.listOwned('actor-17',10)).resolves.toEqual({items:[item(recent,'scheduled')],hasMore:false});
  expect(query.mock.calls[0]![0]).toMatch(/p\.published_at > statement_timestamp\(\)/);
 });
});

it('filters all owned draft metadata in SQL before the limit with bound search and whitelisted sort',async()=>{const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[],rowCount:0}));const reader=new PostgresOwnedDraftListReader({query});await reader.listOwned('actor-17',50,{resource:'story_drafts',q:'100%',status:'draft',sort:'title_desc'});const [sql,values]=query.mock.calls[0]!;expect(sql).toContain('d.author_id = $1');expect(sql).toContain('d.title ILIKE $4');expect(sql).toContain('ORDER BY d.title DESC,d.id DESC LIMIT $2');expect(values).toEqual(['actor-17',51,'100%','%100\\%%','draft']);await expect(reader.listOwned('actor-17',50,{resource:'story_drafts',q:'',status:'all',sort:'title;DROP'})).rejects.toThrow();expect(query).toHaveBeenCalledOnce();});
it('reads an owned grid page with count, filters, SQL order and offset in the same statement',async()=>{const query=vi.fn(async(_sql:string,_values:readonly unknown[]=[])=>({rows:[{total:41,items:[row(recent)]}],rowCount:1}));const reader=new PostgresOwnedDraftListReader({query});await expect(reader.listGrid('actor-17',{resource:'story_drafts',q:'기록%',status:'draft',sort:'title_desc',page:3,perPage:20})).resolves.toMatchObject({total:41,page:3,perPage:20,hasMore:false,items:[item(recent)]});const [sql,values]=query.mock.calls[0]!;expect(sql).toContain('d.author_id=$1 COLLATE "C"');expect(sql).toContain('ORDER BY title DESC,id DESC LIMIT $2 OFFSET $6');expect(sql).toContain('count(*)::int FROM filtered');expect(values).toEqual(['actor-17',20,'기록%','%기록\\%%','draft',40]);});
