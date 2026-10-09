// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { WordPressSource } from '../src/server/wordpress-source';
import { loginLocation } from '../src/server/login-location';
import { selectSourceCookie } from '../src/server/source-session';
const cookie=`wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const origin='https://weact-new.devfor.link';
const sessionData=()=>({ actor: { id:7,label:'운영자' },restNonce:'abc1234567',expiresAt:Date.now()+300000 });
const ops={view:true,create:false,edit:false,delete:false};
const resource={id:'stories.rescue',label:'구조 소식',group:'소식과 활동',type:'stories',placement:'활동 소식',publicUrl:origin+'/?view=stories&tab=rescue',operations:ops};
const item={id:'wp:10',source:'wordpress',sourceId:10,publicId:'e1421946-9047-4c01-b648-994433365967',resource:'stories.rescue',title:'구조',status:'publish',category:'rescue',author:'운영자',createdAt:'2021-01-01T00:00:00Z',modifiedAt:'2026-01-01T00:00:00Z',publishedAt:null,publicUrl:origin+'/?content=e1421946-9047-4c01-b648-994433365967',version:'sha256:'+'b'.repeat(64),operations:ops};
describe('online existing-account source boundary',()=>{
 it('keeps internal transport hostnames out of browser login navigation',()=>{
  const internal=new URL(loginLocation('http://weact-new-nginx-1'));
  expect(internal.origin).toBe(origin);expect(internal.searchParams.get('redirect_to')).toBe(origin+'/admin');
  for(const host of ['localhost','127.0.0.1']){const link=new URL(loginLocation(`http://${host}:18080`));expect(link.searchParams.get('redirect_to')).toBe(`http://${host}:18081/admin`);}
 });
 it('forwards only one logged-in cookie and rejects ambiguous or injected headers',()=>{
  expect(selectSourceCookie(`analytics=secret; ${cookie}; session=secret`)).toBe(cookie);
  for(const bad of [null,'',cookie+'; '+cookie,cookie+'\r\nX-Token: secret','wordpress_logged_in_bad=secret',cookie+'; wordpress_logged_in_'+'b'.repeat(32)+'=other']) expect(selectSourceCookie(bad)).toBeNull();
 });
 it('validates online before requesting data and keeps actor/nonce server-side',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(sessionData())).mockResolvedValueOnce(Response.json({actor:{id:7,label:'운영자'},resources:[resource],writesEnabled:false,secret:'omit'}));
  const source=new WordPressSource(origin,fetcher);const s=await source.authenticate(cookie);
  const ws=await source.workspace(s);expect(ws).toEqual({actor:{id:7,label:'운영자'},resources:[resource],writesEnabled:false});
  expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_cms_session');
  expect(fetcher.mock.calls[0][1].headers).toEqual({Accept:'application/json',Cookie:cookie});
  expect(fetcher.mock.calls[1][1].headers['X-WP-Nonce']).toBe('abc1234567');
  expect(JSON.stringify(ws)).not.toMatch(/abc1234567|signed|secret|restNonce/);
 });
 it('fails before network when cookie is absent; revoked/disabled source sessions retain safe status',async()=>{
  const fetcher=vi.fn();const source=new WordPressSource(origin,fetcher);
  await expect(source.authenticate(null)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});expect(fetcher).not.toHaveBeenCalled();
  for(const [status,code] of [[401,'AUTH_REQUIRED'],[403,'FORBIDDEN']] as const){
   await expect(new WordPressSource(origin,async()=>Response.json({privateToken:'secret'},{status})).authenticate(cookie)).rejects.toMatchObject({code,status});
  }
 });
 it('rejects expired, malformed and unbounded session claims from the source',async()=>{
  for(const data of [{...sessionData(),expiresAt:1},{...sessionData(),actor:{id:0,label:'x'}},{...sessionData(),restNonce:'bad\r\nnonce'},{...sessionData(),expiresAt:Date.now()+366*86400000}])
   await expect(new WordPressSource(origin,async()=>Response.json(data)).authenticate(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('preserves UUID, unknown publication date and canonical version on list/detail, never enables editing',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(sessionData())).mockResolvedValueOnce(Response.json({items:[item],total:1,page:1,perPage:20,hasMore:false}))
   .mockResolvedValueOnce(Response.json({...item,html:'<!-- wp:gallery --><figure><figcaption>사진 설명</figcaption></figure><!-- /wp:gallery -->'}));
  const source=new WordPressSource(origin,fetcher);const s=await source.authenticate(cookie);
  const page=await source.items(s,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'published_desc'});
  expect(page.items[0]).toEqual(item);
  const doc=await source.detail(s,'stories.rescue','wp:10');expect(doc.publicId).toBe(item.publicId);expect(doc.version).toBe(item.version);expect(doc.compatibility.editable).toBe(false);expect(doc.html).toContain('사진 설명');expect(doc.operations.edit).toBe(false);
 });
 it('rejects source category/id mismatches and client query tampering',async()=>{
  const source=new WordPressSource(origin,async()=>Response.json(sessionData()));const s=await source.authenticate(cookie);
  await expect(source.items(s,{resource:'../secrets',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'})).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});
  await expect(source.items(s,{resource:'adopt',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'})).rejects.toMatchObject({code:'FORBIDDEN',status:403});
  await expect(source.detail(s,'stories.rescue','wp:1?private=1')).rejects.toMatchObject({code:'INVALID_REQUEST'});
  const wrong=new WordPressSource(origin,async()=>Response.json({...item,resource:'stories.press',category:'press',html:'secret'}));
  await expect(wrong.detail(s,'stories.rescue','wp:10')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
});

it('uses the independently configured preview return URL without exposing internal transport',()=>{
 const link=new URL(loginLocation('http://weact-new-nginx-1','http://localhost:18082'));
 expect(link.origin).toBe('http://localhost:18080');expect(link.searchParams.get('redirect_to')).toBe('http://localhost:18082/admin');
 expect(()=>loginLocation('http://weact-new-nginx-1','https://evil.test')).toThrow();
 expect(()=>loginLocation('https://weact-new.devfor.link','http://localhost:18082')).toThrow();
});
