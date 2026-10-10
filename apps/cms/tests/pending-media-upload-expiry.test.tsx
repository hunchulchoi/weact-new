import {StrictMode} from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {PendingMediaUploads} from '@/components/PendingMediaUploads';
const props={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),enabled:true};
const file=(name='사진.png')=>new File([new Uint8Array(12)],name,{type:'image/png'});
const now=Date.UTC(2026,9,11,0,0,0);
const expired='임시 사진의 유효기간이 지났습니다. 사진을 다시 선택해 주세요.';
function result(url:string,attachment=3,expiresAt=now+1000){
 const query=new URL(url,'https://cms.example.test').searchParams;
 const identity={resource:query.get('resource'),id:query.get('id'),attachment,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};
 return {resource:identity.resource,id:identity.id,mutationId:query.get('mutationId'),expiresAt,pending:true,asset:{id:attachment,alt:'사진 ALT '+attachment,caption:'설명 '+attachment,width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}}};
}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(now);});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
async function upload(files=[file()]){await act(async()=>{fireEvent.change(screen.getByLabelText('사진 파일 선택'),{target:{files}});});}
async function advance(ms=1000){await act(async()=>{await vi.advanceTimersByTimeAsync(ms);});}
const row=(name='사진.png')=>screen.getByRole('listitem',{name});
const remove=(name='사진.png')=>within(row(name)).getByRole('button',{name:'업로드 목록에서 제거'});
const galleryButton=()=>screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'});
describe('temporary upload expiry recovery',()=>{
 it('announces the exact wall-clock deadline without a click and disables all temporary selections',async()=>{
  const fetcher=vi.fn(async(url:string)=>Response.json(result(url))),insert=vi.fn(),featured=vi.fn();
  vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props} onInsert={insert} onFeatured={featured} onInsertGallery={vi.fn()}/>);
  await upload();await advance(999);
  expect(screen.queryByText(expired)).toBeNull();expect(screen.getByRole('button',{name:'본문에 넣기'})).toHaveProperty('disabled',false);
  await advance(1);expect(screen.getByText(expired)).toBeTruthy();
  for(const name of ['본문에 넣기','대표 사진으로 선택']){const button=screen.getByRole('button',{name});expect(button).toHaveProperty('disabled',true);fireEvent.click(button);}
  expect(screen.getByRole('checkbox',{name:'사진.png 갤러리 선택'})).toHaveProperty('disabled',true);
  expect(insert).not.toHaveBeenCalled();expect(featured).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('disables a gallery containing an expired selected row without inserting a surviving subset',async()=>{
  let next=3;const gallery=vi.fn(),fetcher=vi.fn(async(url:string)=>{const n=next++;return Response.json(result(url,n,n===3?now+1000:now+3000));});
  vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props} onInsertGallery={gallery}/>);
  await upload([file('첫.png'),file('둘.png'),file('셋.png')]);
  for(const name of ['셋.png','첫.png','둘.png'])fireEvent.click(screen.getByRole('checkbox',{name:name+' 갤러리 선택'}));
  expect(galleryButton()).toHaveProperty('disabled',false);await advance();
  expect(galleryButton()).toHaveProperty('disabled',true);fireEvent.click(galleryButton());expect(gallery).not.toHaveBeenCalled();
  fireEvent.click(remove('첫.png'));expect(galleryButton()).toHaveProperty('disabled',false);fireEvent.click(galleryButton());
  expect(gallery).toHaveBeenCalledOnce();expect(gallery.mock.calls[0]?.[0].map((asset:{id:number})=>asset.id)).toEqual([5,4]);
  expect(gallery.mock.calls[0]?.[0]).toMatchObject([{id:5,alt:'사진 ALT 5',caption:'설명 5',width:640,height:480},{id:4,alt:'사진 ALT 4',caption:'설명 4',width:640,height:480}]);
  expect(gallery.mock.calls[0]?.[3].map((receipt:{query:{mutationId:string}})=>receipt.query.mutationId)).toEqual(gallery.mock.calls[0]?.[2]);
  expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it('removes only the local completed row and preserves editor content and inserted tokens',async()=>{
  let token='';const fetcher=vi.fn(async(url:string)=>{const value=result(url);token=value.mutationId!;return Response.json(value);});
  vi.stubGlobal('fetch',fetcher);
  const view=render(<><textarea aria-label="본문" defaultValue="원래 본문과 사진"/><PendingMediaUploads {...props} onInsert={vi.fn()}/></>);
  await upload();view.rerender(<><textarea aria-label="본문" defaultValue="원래 본문과 사진"/><PendingMediaUploads {...props} insertedTokens={[token]} onInsert={vi.fn()}/></>);
  await advance();fireEvent.click(remove());expect(screen.queryByRole('listitem')).toBeNull();
  expect(screen.getByRole('textbox',{name:'본문'})).toHaveProperty('value','원래 본문과 사진');expect(fetcher).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'사진 선택'}));
 });
 it('re-arms the earliest timer and retains the unexpired asset metadata',async()=>{
  let next=3;const fetcher=vi.fn(async(url:string)=>{const n=next++;return Response.json(result(url,n,n===3?now+1000:now+3000));});
  vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props} onInsert={vi.fn()}/>);
  await upload([file('먼저.png'),file('나중.png')]);await advance();expect(within(row('먼저.png')).getByText(expired)).toBeTruthy();
  expect(within(row('나중.png')).queryByText(expired)).toBeNull();fireEvent.click(remove('먼저.png'));
  expect(within(row('나중.png')).getByText('설명 4')).toBeTruthy();await advance(1999);expect(screen.queryByText(expired)).toBeNull();
  await advance(1);expect(within(row('나중.png')).getByText(expired)).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('offers no local expired-success removal before expiration',async()=>{
  vi.stubGlobal('fetch',async(url:string)=>Response.json(result(url)));render(<PendingMediaUploads {...props}/>);await upload();
  expect(screen.queryByRole('button',{name:'업로드 목록에서 제거'})).toBeNull();await advance();expect(remove()).toBeTruthy();
 });
 it('restores keyboard focus to the picker on explicit expired removal',async()=>{
  vi.stubGlobal('fetch',async(url:string)=>Response.json(result(url)));render(<PendingMediaUploads {...props}/>);await upload();await advance();
  vi.useRealTimers();vi.spyOn(Date,'now').mockReturnValue(now+1000);const user=userEvent.setup();remove().focus();await user.keyboard('{Enter}');
  expect(screen.queryByRole('listitem')).toBeNull();expect(document.activeElement).toBe(screen.getByRole('button',{name:'사진 선택'}));
 });
 it('blocks stale removal when upload authority is revoked and restores the local row on re-enable',async()=>{
  vi.stubGlobal('fetch',async(url:string)=>Response.json(result(url)));const view=render(<PendingMediaUploads {...props}/>);await upload();await advance();const old=remove();
  view.rerender(<PendingMediaUploads {...props} enabled={false}/>);expect(remove()).toHaveProperty('disabled',true);fireEvent.click(old);expect(row()).toBeTruthy();
  view.rerender(<PendingMediaUploads {...props}/>);fireEvent.click(remove());expect(screen.queryByRole('listitem')).toBeNull();
 });
 it('blocks local removal under inert and IME composition and permits it after composition ends',async()=>{
  vi.stubGlobal('fetch',async(url:string)=>Response.json(result(url)));render(<div data-testid="host"><PendingMediaUploads {...props}/></div>);await upload();await advance();
  const host=screen.getByTestId('host');host.setAttribute('inert','');fireEvent.click(remove());expect(row()).toBeTruthy();host.removeAttribute('inert');
  fireEvent.compositionStart(remove());fireEvent.click(remove());expect(row()).toBeTruthy();fireEvent.compositionEnd(remove());fireEvent.click(remove());expect(screen.queryByRole('listitem')).toBeNull();
 });
 it('does not remove an expired result while another upload is active',async()=>{
  let count=0,finish!:(response:Response)=>void,lastUrl='';
  const fetcher=vi.fn((url:string)=>{lastUrl=url;return ++count===1?Promise.resolve(Response.json(result(url))):new Promise<Response>(resolve=>{finish=resolve;});});
  vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props}/>);await upload([file('완료.png'),file('진행.png')]);await advance();
  expect(remove('완료.png')).toHaveProperty('disabled',true);fireEvent.click(remove('완료.png'));expect(row('완료.png')).toBeTruthy();
  await act(async()=>{finish(Response.json(result(lastUrl,4,now+5000)));});fireEvent.click(remove('완료.png'));expect(screen.queryByRole('listitem',{name:'완료.png'})).toBeNull();expect(row('진행.png')).toBeTruthy();
 });
 it('cleans the old owner timer and ignores its old removal handler',async()=>{
  const fetcher=vi.fn(async(url:string)=>Response.json(result(url)));vi.stubGlobal('fetch',fetcher);
  const view=render(<PendingMediaUploads {...props}/>);await upload();await advance();const old=remove();
  view.rerender(<PendingMediaUploads {...props} id="wp:11"/>);fireEvent.click(old);await advance(30000);
  expect(screen.queryByText(expired)).toBeNull();expect(screen.queryByRole('listitem')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('recovers capacity from twenty expired rows without renewing or resending any old request',async()=>{
  let attachment=3;const fetcher=vi.fn(async(url:string)=>Response.json(result(url,attachment++,Date.now()+1000)));
  vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props}/>);
  await upload(Array.from({length:20},(_,i)=>file('사진'+i+'.png')));expect(screen.getAllByRole('listitem')).toHaveLength(20);
  const originalTokens=fetcher.mock.calls.map(call=>new URL(call[0],'https://cms.example.test').searchParams.get('mutationId'));
  await advance();expect(screen.getAllByText(expired)).toHaveLength(20);expect(fetcher).toHaveBeenCalledTimes(20);
  fireEvent.click(remove('사진0.png'));await upload([file('새 사진.png')]);expect(fetcher).toHaveBeenCalledTimes(21);
  expect(screen.getAllByRole('listitem')).toHaveLength(20);expect(originalTokens).not.toContain(new URL(fetcher.mock.calls[20]![0],'https://cms.example.test').searchParams.get('mutationId'));
  expect(within(row('새 사진.png')).queryByText(expired)).toBeNull();expect(within(row('사진1.png')).getByText(expired)).toBeTruthy();
 });
 it('removes only one expired local identity when filenames match',async()=>{
  let attachment=3;vi.stubGlobal('fetch',async(url:string)=>Response.json(result(url,attachment++)));
  render(<PendingMediaUploads {...props}/>);await upload([file('같은.png'),file('같은.png')]);await advance();
  const rows=screen.getAllByRole('listitem',{name:'같은.png'});fireEvent.click(within(rows[0]!).getByRole('button',{name:'업로드 목록에서 제거'}));
  const remaining=screen.getByRole('listitem',{name:'같은.png'});expect(within(remaining).getByText('설명 4')).toBeTruthy();expect(within(remaining).queryByText('설명 3')).toBeNull();
 });
 it('has one deadline timer under StrictMode and clears it on unmount',async()=>{
  const fetcher=vi.fn(async(url:string)=>Response.json(result(url)));vi.stubGlobal('fetch',fetcher);
  const view=render(<StrictMode><PendingMediaUploads {...props}/></StrictMode>);await upload();
  expect(vi.getTimerCount()).toBe(1);view.unmount();expect(vi.getTimerCount()).toBe(0);await advance();expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
