import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PendingMediaUploads } from '../src/components/PendingMediaUploads';
const props={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),enabled:true};
const file=(name='동물.png',type='image/png',size=12)=>new File([new Uint8Array(size)],name,{type});
function data(url:string,attachment=3){const p=new URL(url,'https://cms.example.test').searchParams;const identity={resource:p.get('resource'),id:p.get('id'),attachment,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {resource:identity.resource,id:identity.id,mutationId:p.get('mutationId'),expiresAt:Date.now()+900000,pending:true,asset:{id:attachment,alt:'구조 동물',caption:'치료 중',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}}};}
const input=()=>screen.getByLabelText('사진 파일 선택') as HTMLInputElement;
const row=(name:string)=>screen.getByRole('listitem',{name});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('pending CMS photo uploads',()=>{
  it('sends the actual File as raw bytes with the exact owner/version/query and clears captured input',async()=>{
    const fetch=vi.fn().mockImplementation((url:string)=>Promise.resolve(Response.json(data(url))));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    const photo=file('private-original-name.png');await userEvent.upload(input(),photo);
    expect(await screen.findByText('업로드 완료')).toBeTruthy();expect(screen.getByText('사진은 저장 전 임시 보관됩니다.')).toBeTruthy();
    const [url,init]=fetch.mock.calls[0];const p=new URL(url,'https://cms.example.test').searchParams;
    expect([...p.keys()]).toEqual(['resource','id','version','mutationId']);expect(p.get('resource')).toBe(props.resource);expect(p.get('id')).toBe(props.id);expect(p.get('version')).toBe(props.version);expect(p.get('mutationId')).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(url).not.toContain(photo.name);expect(init).toMatchObject({method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'image/png'},body:photo});expect(init.signal).toBeInstanceOf(AbortSignal);expect(input().value).toBe('');
    expect(screen.getByRole('img',{name:'구조 동물'}).getAttribute('src')).toMatch(/^\/api\/cms\/media\?/);expect(screen.queryByRole('button',{name:/본문에|삽입/})).toBeNull();
  });
  it('uploads multiple files sequentially and shows each pending/processing state',async()=>{
    const pending:{url:string;resolve:(response:Response)=>void}[]=[];
    const fetch=vi.fn().mockImplementation((url:string)=>new Promise<Response>(resolve=>pending.push({url,resolve})));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    await userEvent.upload(input(),[file('첫 사진.png'),file('둘째 사진.jpg','image/jpeg')]);
    expect(fetch).toHaveBeenCalledTimes(1);expect(within(row('첫 사진.png')).getByRole('status').textContent).toContain('업로드 중');expect(within(row('둘째 사진.jpg')).getByText('업로드 대기')).toBeTruthy();
    await act(async()=>pending[0]!.resolve(Response.json(data(pending[0]!.url,3))));await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1][1].headers).toEqual({'Content-Type':'image/jpeg'});
    await act(async()=>pending[1]!.resolve(Response.json(data(pending[1]!.url,4))));await waitFor(()=>expect(screen.getAllByText('업로드 완료')).toHaveLength(2));
  });
  it('retries a failed request with the same mutation UUID, File and original version snapshot',async()=>{
    const fetch=vi.fn().mockRejectedValueOnce(new Error('private network secret')).mockImplementation((url:string)=>Promise.resolve(Response.json(data(url))));vi.stubGlobal('fetch',fetch);const view=render(<PendingMediaUploads {...props}/>);const photo=file();
    await userEvent.upload(input(),photo);expect(await screen.findByRole('alert')).toHaveProperty('textContent','사진을 업로드하지 못했습니다. 같은 사진으로 다시 시도해 주세요.');expect(screen.queryByText('private network secret')).toBeNull();
    view.rerender(<PendingMediaUploads {...props} version={'sha256:'+'c'.repeat(64)}/>);
    await userEvent.click(screen.getByRole('button',{name:'다시 시도'}));expect(await screen.findByText('업로드 완료')).toBeTruthy();
    expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[0][0]);expect(fetch.mock.calls[1][1].body).toBe(photo);
  });
  it('cancels without forgetting the File/receipt and ignores a late committed response after retry',async()=>{
    let resolve!:(response:Response)=>void;let firstUrl='';const fetch=vi.fn().mockImplementationOnce((url:string)=>{firstUrl=url;return new Promise<Response>(r=>{resolve=r;});}).mockImplementation((url:string)=>Promise.resolve(Response.json(data(url))));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);const photo=file();await userEvent.upload(input(),photo);
    const signal=fetch.mock.calls[0][1].signal;await userEvent.click(screen.getByRole('button',{name:'취소'}));expect(signal.aborted).toBe(true);expect(screen.getByText('취소됨')).toBeTruthy();
    await userEvent.click(screen.getByRole('button',{name:'다시 시도'}));expect(await screen.findByText('업로드 완료')).toBeTruthy();expect(fetch.mock.calls[1][0]).toBe(firstUrl);expect(fetch.mock.calls[1][1].body).toBe(photo);
    await act(async()=>resolve(Response.json({...data(firstUrl),asset:{...data(firstUrl).asset,caption:'오래된 응답'}})));expect(screen.queryByText('오래된 응답')).toBeNull();expect(screen.getByText('업로드 완료')).toBeTruthy();
  });
  it('aborts on unmount and owner changes without showing previous private filenames or results',async()=>{
    const pending:{url:string;resolve:(response:Response)=>void}[]=[];const fetch=vi.fn().mockImplementation((url:string)=>new Promise<Response>(resolve=>pending.push({url,resolve})));vi.stubGlobal('fetch',fetch);
    const view=render(<PendingMediaUploads {...props}/>);await userEvent.upload(input(),file('이전 비공개 사진.png'));const firstSignal=fetch.mock.calls[0][1].signal;
    view.rerender(<PendingMediaUploads {...props} id="wp:20"/>);expect(firstSignal.aborted).toBe(true);expect(screen.queryByText('이전 비공개 사진.png')).toBeNull();
    await userEvent.upload(input(),file('현재 사진.png'));expect(fetch.mock.calls[1][0]).toContain('id=wp%3A20');view.unmount();expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
    await act(async()=>{for(const p of pending)p.resolve(Response.json(data(p.url)));});expect(screen.queryByText('업로드 완료')).toBeNull();
  });
  it('disables picking/retry and aborts an upload if edit permission is withdrawn',async()=>{
    const fetch=vi.fn().mockImplementation(()=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetch);const view=render(<PendingMediaUploads {...props} enabled={false}/>);
    expect(input().disabled).toBe(true);fireEvent.change(input(),{target:{files:[file()]}});expect(fetch).not.toHaveBeenCalled();
    view.rerender(<PendingMediaUploads {...props}/>);fireEvent.change(input(),{target:{files:[file()]}});expect(fetch).toHaveBeenCalledTimes(1);view.rerender(<PendingMediaUploads {...props} enabled={false}/>);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);expect(input().disabled).toBe(true);expect(screen.getByRole('button',{name:'다시 시도'})).toHaveProperty('disabled',true);
  });
  it('rejects invalid MIME and short/oversized files locally without sending them',async()=>{
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    const oversized=file('초과.png');Object.defineProperty(oversized,'size',{value:20971521});fireEvent.change(input(),{target:{files:[file('그림.svg','image/svg+xml'),file('짧은.png','image/png',11),oversized]}});
    expect(screen.getAllByRole('alert')).toHaveLength(3);expect(fetch).not.toHaveBeenCalled();expect(screen.getAllByRole('button',{name:'다시 시도'}).every(button=>(button as HTMLButtonElement).disabled)).toBe(true);
  });
  it('caps the queue at 20 files and allows reselection after input reset',async()=>{
    const fetch=vi.fn().mockImplementation(()=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);
    await userEvent.upload(input(),Array.from({length:21},(_,i)=>file(`사진${i}.png`)));expect(screen.getAllByRole('listitem')).toHaveLength(20);expect(screen.getByRole('alert').textContent).toContain('최대 20장');
    await userEvent.upload(input(),file('더 많은 사진.png'));expect(screen.getAllByRole('listitem')).toHaveLength(20);expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('rejects mismatched/malformed successful JSON rather than exposing source text or unsafe thumbnails',async()=>{
    const fetch=vi.fn().mockImplementation((url:string)=>Promise.resolve(Response.json({...data(url),id:'wp:99',private:'secret',asset:{...data(url).asset,thumbnail:{...data(url).asset.thumbnail,sha:'invalid'}}})));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);await userEvent.upload(input(),file());expect(await screen.findByRole('alert')).toBeTruthy();expect(screen.queryByRole('img')).toBeNull();expect(screen.queryByText('secret')).toBeNull();
  });
  it('keeps successful caption/status visible when the image fails to load',async()=>{
    const fetch=vi.fn().mockImplementation((url:string)=>Promise.resolve(Response.json(data(url))));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);await userEvent.upload(input(),file());const image=await screen.findByRole('img',{name:'구조 동물'});fireEvent.error(image);expect(screen.getByText('사진을 확인할 수 없습니다.')).toBeTruthy();expect(screen.getByText('치료 중')).toBeTruthy();expect(screen.getByText('업로드 완료')).toBeTruthy();
  });
  it('uses safe Korean error codes and never renders upstream error messages',async()=>{
    const fetch=vi.fn().mockResolvedValue(Response.json({error:{code:'CONFLICT',message:'secret database trace'}},{status:409}));vi.stubGlobal('fetch',fetch);render(<PendingMediaUploads {...props}/>);await userEvent.upload(input(),file());expect(await screen.findByRole('alert')).toHaveProperty('textContent','글이 다른 곳에서 수정되었습니다. 새로 열어 다시 확인해 주세요.');expect(screen.queryByText('secret database trace')).toBeNull();
  });
});
