import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DocumentMedia} from '../src/components/document-media';
import type {CmsMediaLibraryItem,CmsMediaLibraryPage} from '../src/contracts/media-library';

const resource='stories.rescue',id='wp:10';
function page(number:number,total:number,owner=id):CmsMediaLibraryPage{
 const count=Math.min(20,Math.max(0,total-(number-1)*20));
 return {resource,id:owner,page:number,perPage:20,total,hasMore:number*20<total,items:Array.from({length:count},(_,n)=>{
  const attachment=(number-1)*20+n+3,image={resource,id:owner,attachment,uuid:'01234567-89ab-cdef-0123-'+String(attachment).padStart(12,'0'),version:1,sha:'a'.repeat(64),variant:'detail_960' as const};
  return{id:attachment,alt:'실제 ALT '+attachment,caption:'저장된 설명 '+attachment,width:4,height:4,image,thumbnail:{...image,variant:'card_320' as const}};
 })};
}
const toggle=()=>screen.getByRole('button',{name:'사진 목록'});
const recovery=()=>screen.getByRole('button',{name:'첫 사진 페이지로'});
async function emptySecondPage(){await userEvent.click(toggle());await screen.findByText('저장된 설명 3');await userEvent.click(screen.getByRole('button',{name:'다음 사진'}));await screen.findByText('이 페이지에 저장된 사진이 없습니다.');}
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

describe('CP214 saved-library empty page recovery',()=>{
 it('offers explicit first-page recovery after total shrinks and navigation disappears',async()=>{
  const first=page(1,21),empty=page(2,20),fresh=page(1,20),fetch=vi.fn().mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(empty)).mockResolvedValueOnce(Response.json(fresh));vi.stubGlobal('fetch',fetch);
  render(<DocumentMedia resource={resource} id={id}/>);await emptySecondPage();expect(screen.queryByRole('navigation',{name:'사진 목록 페이지'})).toBeNull();expect(fetch).toHaveBeenCalledTimes(2);
  await userEvent.click(recovery());expect(await screen.findByText('저장된 설명 3')).toBeTruthy();expect(fetch).toHaveBeenCalledTimes(3);expect(fetch.mock.calls[2][0]).toBe('/api/cms/media-library?resource=stories.rescue&id=wp%3A10&page=1&perPage=20');expect(fetch.mock.calls[2][1]).toMatchObject({credentials:'same-origin',cache:'no-store'});expect(screen.queryByRole('button',{name:'첫 사진 페이지로'})).toBeNull();
 });
 it('recovers with Enter and retains keyboard focus on the library toggle while loading',async()=>{
  let resolve!:(response:Response)=>void;const fetch=vi.fn().mockResolvedValueOnce(Response.json(page(1,21))).mockResolvedValueOnce(Response.json(page(2,0))).mockImplementationOnce(()=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetch);
  render(<DocumentMedia resource={resource} id={id}/>);await emptySecondPage();recovery().focus();await userEvent.keyboard('[Enter]');expect(document.activeElement).toBe(toggle());expect(screen.getByRole('status').textContent).toContain('사진을 불러오고');expect(fetch).toHaveBeenCalledTimes(3);
  await act(async()=>resolve(Response.json(page(1,0))));expect(await screen.findByText('저장된 사진이 없습니다.')).toBeTruthy();expect(document.activeElement).toBe(toggle());expect(screen.queryByRole('button',{name:'첫 사진 페이지로'})).toBeNull();
 });
 it('clears prior gallery choices and preserves recovered complete asset values when selected again',async()=>{
  const fresh=page(1,2),insert=vi.fn<(assets:CmsMediaLibraryItem[],token:string)=>void>();vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json(page(1,21))).mockResolvedValueOnce(Response.json(page(2,2))).mockResolvedValueOnce(Response.json(fresh)));
  render(<DocumentMedia resource={resource} id={id} enabled onInsertGallery={insert}/>);await userEvent.click(toggle());await screen.findByText('저장된 설명 3');await userEvent.click(screen.getByRole('checkbox',{name:'저장된 설명 3 갤러리 선택'}));await userEvent.click(screen.getByRole('checkbox',{name:'저장된 설명 4 갤러리 선택'}));await userEvent.click(screen.getByRole('button',{name:'다음 사진'}));await screen.findByText('이 페이지에 저장된 사진이 없습니다.');expect(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'})).toHaveProperty('disabled',true);
  await userEvent.click(recovery());await screen.findByText('저장된 설명 3');expect(screen.getByRole('checkbox',{name:'저장된 설명 3 갤러리 선택'})).toHaveProperty('checked',false);expect(insert).not.toHaveBeenCalled();await userEvent.click(screen.getByRole('checkbox',{name:'저장된 설명 4 갤러리 선택'}));await userEvent.click(screen.getByRole('checkbox',{name:'저장된 설명 3 갤러리 선택'}));await userEvent.click(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));expect(insert.mock.calls[0][0]).toEqual([fresh.items[1],fresh.items[0]]);
 });
 it('aborts recovery on owner change and never renders an ignored late private response',async()=>{
  let resolve!:(response:Response)=>void;const fetch=vi.fn().mockResolvedValueOnce(Response.json(page(1,21))).mockResolvedValueOnce(Response.json(page(2,20))).mockImplementationOnce(()=>new Promise<Response>(done=>{resolve=done;})).mockResolvedValueOnce(Response.json(page(1,0,'wp:20')));vi.stubGlobal('fetch',fetch);
  const view=render(<DocumentMedia resource={resource} id={id}/>);await emptySecondPage();await userEvent.click(recovery());const signal=fetch.mock.calls[2][1].signal as AbortSignal;view.rerender(<DocumentMedia resource={resource} id="wp:20"/>);expect(signal.aborted).toBe(true);expect(toggle().getAttribute('aria-expanded')).toBe('false');await act(async()=>resolve(Response.json(page(1,20))));expect(screen.queryByText('저장된 설명 3')).toBeNull();await userEvent.click(toggle());expect(await screen.findByText('저장된 사진이 없습니다.')).toBeTruthy();expect(fetch.mock.calls[3][0]).toContain('id=wp%3A20&page=1');
 });
 it('keeps safe authority errors and retries page one without resurrecting edit selections',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(Response.json(page(1,21))).mockResolvedValueOnce(Response.json(page(2,20))).mockResolvedValueOnce(Response.json({error:{code:'FORBIDDEN',message:'PRIVATE source details'}},{status:403})).mockResolvedValueOnce(Response.json(page(1,2)));vi.stubGlobal('fetch',fetch);const insert=vi.fn(),props={resource,id,onInsertGallery:insert},view=render(<DocumentMedia {...props} enabled/>);await emptySecondPage();await userEvent.click(recovery());expect(await screen.findByRole('alert')).toHaveProperty('textContent','사진을 볼 권한이 없습니다.');view.rerender(<DocumentMedia {...props} enabled={false}/>);await userEvent.click(screen.getByRole('button',{name:'다시 시도'}));await screen.findByText('저장된 설명 3');expect(fetch.mock.calls[3][0]).toContain('page=1');expect(screen.queryByRole('checkbox')).toBeNull();expect(insert).not.toHaveBeenCalled();expect(document.body.textContent).not.toContain('PRIVATE');
 });
 it('keeps an initially empty first page simple and does not auto-fetch a recovery loop',async()=>{
  const fetch=vi.fn().mockResolvedValue(Response.json(page(1,0)));vi.stubGlobal('fetch',fetch);render(<DocumentMedia resource={resource} id={id}/>);await userEvent.click(toggle());await screen.findByText('저장된 사진이 없습니다.');expect(screen.queryByRole('button',{name:'첫 사진 페이지로'})).toBeNull();await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));expect(screen.queryByRole('img')).toBeNull();
 });
});
