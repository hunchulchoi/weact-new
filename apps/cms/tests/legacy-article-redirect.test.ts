import {describe,expect,it,vi} from 'vitest';
import {legacyArticleRedirect} from '@/server/legacy-article-redirect';

const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
type Query=(sql:string,values:readonly unknown[])=>Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
function request(path:string,query='com_board_basic=read_form&com_board_idx=70&com_board_id=16'){
 return new Request('https://weact-new.devfor.link'+path+'?'+query);
}

describe('Next legacy article URL redirects',()=>{
 it.each([
  ['/base/board/act_read.php','16'],
  ['/base/board/thehome_read.php','18'],
  ['/base/board/press_read.php','19'],
  ['/base/board/news_read.php','7'],
  ['/default/board/donateHistory_read.php','8'],
 ] as const)('301 redirects a published source identity for %s',async(path,board)=>{
  const query=vi.fn<Query>(async()=>({rows:[{public_id:id,source_url:`https://weactkorea.org${path}?com_board_basic=read_form&com_board_idx=70&com_board_id=${board}`}],rowCount:1}));
  const response=await legacyArticleRedirect(request(path,`com_board_basic=read_form&com_board_idx=70&com_board_id=${board}`),query);
  expect(response.status).toBe(301);
  expect(response.headers.get('location')).toBe(`https://weact-new.devfor.link/?content=${id}`);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(query).toHaveBeenCalledOnce();
  expect(query.mock.calls[0]![1]).toEqual([`https://weactkorea.org${path}?com_board_basic=read_form&com_board_idx=70&com_board_id=${board}`]);
  expect(query.mock.calls[0]![0]).toContain("publication_status='published'");
  expect(query.mock.calls[0]![0]).toContain('published_at<=statement_timestamp()');
 });

 it.each([
  ['/base/board/unknown.php','com_board_basic=read_form&com_board_idx=70&com_board_id=16'],
  ['/base/board/act_read.php','com_board_basic=read_form&com_board_idx=70&com_board_id=18'],
  ['/base/board/act_read.php','com_board_basic=read_form&com_board_idx=0&com_board_id=16'],
  ['/base/board/act_read.php','com_board_basic=read_form&com_board_idx=9007199254740992&com_board_id=16'],
  ['/base/board/act_read.php','com_board_basic=read_form&com_board_idx=70&com_board_idx=71&com_board_id=16'],
  ['/base/board/act_read.php','com_board_basic=read_form&com_board_idx=70&com_board_id=16&extra=x'],
 ] as const)('fails closed on malformed legacy identity %s?%s without querying',async(path,queryString)=>{
  const query=vi.fn<Query>();
  const response=await legacyArticleRedirect(request(path,queryString),query);
  expect(response.status).toBe(404);
  expect(query).not.toHaveBeenCalled();
 });

 it('returns 404 for unknown or unpublished identities without a legacy fallback',async()=>{
  const query=vi.fn<Query>(async()=>({rows:[],rowCount:0}));
  const response=await legacyArticleRedirect(request('/base/board/act_read.php'),query);
  expect(response.status).toBe(404);
  expect(query.mock.calls[0]![0]).toContain("publication_status='published'");
  expect(query.mock.calls[0]![0]).toContain("NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications");
 });

 it('uses the configured public origin instead of the incoming Host header',async()=>{
  const query=vi.fn<Query>(async()=>({rows:[{public_id:id,source_url:'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=16'}],rowCount:1}));
  const response=await legacyArticleRedirect(new Request('https://attacker.example/base/board/act_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=16'),query);
  expect(response.headers.get('location')).toBe(`https://weact-new.devfor.link/?content=${id}`);
 });

 it('returns a sanitized 503 for duplicate, malformed, or unavailable database identities',async()=>{
  const duplicate=await legacyArticleRedirect(request('/base/board/act_read.php'),vi.fn<Query>(async()=>({rows:[{public_id:id,source_url:'one'},{public_id:id,source_url:'two'}],rowCount:2})));
  expect(duplicate.status).toBe(503);
  const malformed=await legacyArticleRedirect(request('/base/board/act_read.php'),vi.fn<Query>(async()=>({rows:[{public_id:'wp:12',source_url:'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=16'}],rowCount:1})));
  expect(malformed.status).toBe(503);
  const mismatched=await legacyArticleRedirect(request('/base/board/act_read.php'),vi.fn<Query>(async()=>({rows:[{public_id:id,source_url:'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=71&com_board_id=16'}],rowCount:1})));
  expect(mismatched.status).toBe(503);
  const unavailable=await legacyArticleRedirect(request('/base/board/act_read.php'),vi.fn<Query>(async()=>{throw new Error('private database detail');}));
  expect(unavailable.status).toBe(503);
  expect(await unavailable.text()).not.toContain('private database detail');
 });
});
