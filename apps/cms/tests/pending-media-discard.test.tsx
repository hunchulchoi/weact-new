import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {PendingMediaUploads} from '@/components/PendingMediaUploads';

const props={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),enabled:true};
const file=(name='사진.png',type='image/png',size=12)=>new File([new Uint8Array(size)],name,{type});
const input=()=>screen.getByLabelText('사진 파일 선택');
const row=(name:string)=>screen.getByRole('listitem',{name});
const discard=(name:string)=>within(row(name)).getByRole('button',{name:'목록에서 제거'});
function result(url:string){const q=new URL(url,'https://cms.example.test').searchParams,identity={resource:q.get('resource'),id:q.get('id'),attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {resource:identity.resource,id:identity.id,mutationId:q.get('mutationId'),expiresAt:Date.now()+900000,pending:true,asset:{id:3,alt:'현재 사진',caption:'설명',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}}};}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('discard failed local CMS upload jobs',()=>{
  it('recovers capacity after 20 invalid files without sending any of them',async()=>{
    const fetch=vi.fn().mockImplementation((url:string)=>Promise.resolve(Response.json(result(url))));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    fireEvent.change(input(),{target:{files:Array.from({length:20},(_,i)=>file(`잘못된${i}.svg`,'image/svg+xml'))}});
    expect(screen.getAllByRole('listitem')).toHaveLength(20);expect(fetch).not.toHaveBeenCalled();
    await userEvent.click(discard('잘못된0.svg'));
    const valid=file('새 사진.png');fireEvent.change(input(),{target:{files:[valid]}});
    expect(await screen.findByText('업로드 완료')).toBeTruthy();expect(screen.getAllByRole('listitem')).toHaveLength(20);expect(fetch).toHaveBeenCalledTimes(1);expect(fetch.mock.calls[0][1].body).toBe(valid);expect(screen.queryByText('잘못된0.svg')).toBeNull();
  });
  it('discards a canceled local row without resending, deleting remotely or resurrecting a late response',async()=>{
    let finish!:(r:Response)=>void;const fetch=vi.fn().mockImplementation(()=>new Promise<Response>(resolve=>{finish=resolve;}));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    fireEvent.change(input(),{target:{files:[file()]}});const [url,init]=fetch.mock.calls[0];
    await userEvent.click(within(row('사진.png')).getByRole('button',{name:'취소'}));expect(init.signal.aborted).toBe(true);
    expect(screen.getByText('서버에서 완료됐을 수 있습니다. 다시 시도하면 같은 요청을 확인합니다.')).toBeTruthy();
    await userEvent.click(discard('사진.png'));expect(screen.queryByRole('listitem')).toBeNull();expect(fetch).toHaveBeenCalledTimes(1);
    await act(async()=>finish(Response.json(result(url))));expect(screen.queryByText('업로드 완료')).toBeNull();expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('preserves another failed photo and its original immutable retry request',async()=>{
    const fetch=vi.fn().mockRejectedValue(new Error());vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);const photos=[file('제거.png'),file('보존.png')];
    fireEvent.change(input(),{target:{files:photos}});await waitFor(()=>expect(screen.getAllByRole('alert')).toHaveLength(2));const retained=fetch.mock.calls[1];
    await userEvent.click(discard('제거.png'));expect(screen.queryByText('제거.png')).toBeNull();
    fetch.mockImplementation((url:string)=>Promise.resolve(Response.json(result(url))));await userEvent.click(within(row('보존.png')).getByRole('button',{name:'다시 시도'}));
    expect(await screen.findByText('업로드 완료')).toBeTruthy();expect(fetch.mock.calls[2][0]).toBe(retained[0]);expect(fetch.mock.calls[2][1].body).toBe(photos[1]);
  });
  it('removes exactly one job even when two local filenames are identical',async()=>{
    vi.stubGlobal('fetch',vi.fn());render(<PendingMediaUploads {...props}/>);fireEvent.change(input(),{target:{files:[file('동일.svg','image/svg+xml'),file('동일.svg','image/svg+xml')]}});
    const rows=screen.getAllByRole('listitem',{name:'동일.svg'});await userEvent.click(within(rows[0]!).getByRole('button',{name:'목록에서 제거'}));expect(screen.getAllByRole('listitem',{name:'동일.svg'})).toHaveLength(1);
  });
  it('does not discard an uploading/pending/successful photo or disturb a different active upload',async()=>{
    let finish!:(r:Response)=>void;const fetch=vi.fn().mockImplementation(()=>new Promise<Response>(resolve=>{finish=resolve;}));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    fireEvent.change(input(),{target:{files:[file('무효.svg','image/svg+xml'),file('처리.png'),file('대기.png')]}});
    const [url,init]=fetch.mock.calls[0];expect(within(row('처리.png')).queryByRole('button',{name:'목록에서 제거'})).toBeNull();expect(within(row('대기.png')).queryByRole('button',{name:'목록에서 제거'})).toBeNull();
    await userEvent.click(discard('무효.svg'));expect(init.signal.aborted).toBe(false);expect(fetch).toHaveBeenCalledTimes(1);
    await act(async()=>finish(Response.json(result(url))));expect(within(row('처리.png')).queryByRole('button',{name:'목록에서 제거'})).toBeNull();expect(within(row('처리.png')).getByText('업로드 완료')).toBeTruthy();
  });
  it('keeps local input when permission is withdrawn and a stale discard handler is invoked',async()=>{
    vi.stubGlobal('fetch',vi.fn());const view=render(<PendingMediaUploads {...props}/>);fireEvent.change(input(),{target:{files:[file('보존.svg','image/svg+xml')]}});const old=discard('보존.svg');
    view.rerender(<PendingMediaUploads {...props} enabled={false}/>);expect(discard('보존.svg')).toHaveProperty('disabled',true);fireEvent.click(old);expect(row('보존.svg')).toBeTruthy();
    view.rerender(<PendingMediaUploads {...props}/>);expect(discard('보존.svg')).toHaveProperty('disabled',false);
  });
  it('does not let an old owner button remove a new owner file with the same filename',()=>{
    vi.stubGlobal('fetch',vi.fn());const view=render(<PendingMediaUploads {...props}/>);fireEvent.change(input(),{target:{files:[file('같음.svg','image/svg+xml')]}});const old=discard('같음.svg');
    view.rerender(<PendingMediaUploads {...props} id="wp:20"/>);fireEvent.change(input(),{target:{files:[file('같음.svg','image/svg+xml')]}});fireEvent.click(old);expect(row('같음.svg')).toBeTruthy();
  });
  it('returns keyboard focus to the photo picker after explicit discard',async()=>{
    const user=userEvent.setup();vi.stubGlobal('fetch',vi.fn());render(<PendingMediaUploads {...props}/>);fireEvent.change(input(),{target:{files:[file('무효.svg','image/svg+xml')]}});
    discard('무효.svg').focus();await user.keyboard('{Enter}');expect(screen.queryByRole('listitem')).toBeNull();expect(document.activeElement).toBe(screen.getByRole('button',{name:'사진 선택'}));
  });
});
