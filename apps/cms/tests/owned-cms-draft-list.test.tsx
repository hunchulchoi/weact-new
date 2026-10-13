import {afterEach,describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {OwnedCmsDraftList} from '@/components/OwnedCmsDraftList';

const id='f2b0c801-5708-4e0d-a242-5ac30103f760',other='11111111-1111-4111-8111-111111111111';
const draft=(draftId=id,status:'draft'|'published'|'revoked'|'scheduled'='draft')=>({id:draftId,resource:'stories.rescue',version:3,title:`소식 ${draftId===id?'초안':'기록'}`,updatedAt:'2026-10-10T02:00:00Z',status});
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('Next-owned CMS draft list',()=>{
 it('loads private metadata and gives each supported item an exact edit link',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>response({items:[draft(),draft(other,'published'),draft('22222222-2222-4222-8222-222222222222','revoked'),draft('33333333-3333-4333-8333-333333333333','scheduled')],hasMore:false})));
  render(<OwnedCmsDraftList/>);expect(await screen.findByRole('link',{name:'새 활동 소식 작성'})).toBeTruthy();
  expect((await screen.findByRole('link',{name:'소식 초안'})).getAttribute('href')).toBe(`/admin/owned-drafts/${id}?resource=stories.rescue`);
  expect(screen.getByText('공개 중')).toBeTruthy();expect(screen.getByText('철회됨')).toBeTruthy();expect(screen.getByText('예약')).toBeTruthy();
  expect(screen.getByText(/초안은 글쓴이 본인만 관리할 수 있습니다/)).toBeTruthy();expect(document.body.textContent).not.toContain('<p>');
 });
 it('publishes or revokes only after explicit action and reloads metadata',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(response({items:[draft()],hasMore:false})).mockResolvedValueOnce(response({contentId:id,version:'sha256:'+'a'.repeat(64),status:'published'})).mockResolvedValueOnce(response({items:[draft(id,'published')],hasMore:false}));
  vi.stubGlobal('fetch',fetcher);vi.spyOn(window,'confirm').mockReturnValue(true);render(<OwnedCmsDraftList/>);fireEvent.click(await screen.findByRole('button',{name:'게시'}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(3));expect(fetcher.mock.calls[1]![0]).toBe(`/api/cms/owned-drafts/${id}/publish`);expect(fetcher.mock.calls[1]![1]).toMatchObject({method:'POST',credentials:'same-origin'});expect(await screen.findByRole('button',{name:'공개 철회'})).toBeTruthy();
 });
 it('sends unauthenticated users to Next login and keeps unavailable states retryable',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>response({error:{code:'AUTH_REQUIRED'}},401)));render(<OwnedCmsDraftList/>);expect((await screen.findByRole('link',{name:'Next CMS 로그인'})).getAttribute('href')).toBe('/admin/login');
 });
});

it('deletes only after confirmation and keeps revoked posts without a publish button',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(response({items:[draft(id,'revoked')],hasMore:false})).mockResolvedValueOnce(response({id,deleted:true})).mockResolvedValueOnce(response({items:[],hasMore:false}));
 vi.stubGlobal('fetch',fetcher);vi.spyOn(window,'confirm').mockReturnValue(true);render(<OwnedCmsDraftList/>);
 const remove=await screen.findByRole('button',{name:'삭제'});expect(screen.queryByRole('button',{name:'게시'})).toBeNull();fireEvent.click(remove);
 await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(3));expect(fetcher.mock.calls[1]).toEqual([`/api/cms/owned-drafts/${id}`,expect.objectContaining({method:'DELETE',body:JSON.stringify({resource:'stories.rescue',version:3})})]);
});
