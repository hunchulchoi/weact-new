import { describe,it,expect,vi,afterEach } from 'vitest';
import { render,screen,waitFor,cleanup,fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DocumentMedia } from '../src/components/document-media';
const identity={resource:'stories.rescue',id:'wp:10',attachment:3,uuid:'01234567-89ab-cdef-0123-456789abcdef',version:1,sha:'a'.repeat(64),variant:'detail_960'};
const result={resource:identity.resource,id:identity.id,items:[{id:3,alt:'구조 동물',caption:'원본 캡션',width:4,height:4,thumbnail:{...identity,variant:'card_320'},image:identity}],page:1,perPage:20,total:1,hasMore:false};
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('saved document photo library',()=>{
  it('loads only after opening and shows Korean text and authenticated thumbnails',async()=>{
    const fetch=vi.fn().mockResolvedValue(Response.json(result));vi.stubGlobal('fetch',fetch);
    render(<DocumentMedia resource="stories.rescue" id="wp:10" />);
    expect(fetch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
    expect(await screen.findByText('원본 캡션')).toBeTruthy();
    expect(screen.getByRole('img',{name:'구조 동물'}).getAttribute('src')).toMatch(/^\/api\/cms\/media\?/);
    expect(fetch.mock.calls[0][0]).toBe('/api/cms/media-library?resource=stories.rescue&id=wp%3A10&page=1&perPage=20');
    expect(fetch.mock.calls[0][1]).toMatchObject({cache:'no-store',credentials:'same-origin'});
    expect(screen.queryByRole('button',{name:/삽입|업로드|저장/})).toBeNull();
  });
  it('shows pending status and retries a safe error without editing document input',async()=>{
    let resolve!:(r:Response)=>void;
    const fetch=vi.fn().mockImplementationOnce(()=>new Promise<Response>(r=>{resolve=r;})).mockResolvedValueOnce(Response.json(result));vi.stubGlobal('fetch',fetch);
    render(<><input aria-label="제목" defaultValue="수정 중인 제목"/><DocumentMedia resource="stories.rescue" id="wp:10" /></>);
    await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
    expect(screen.getByRole('status').textContent).toContain('사진을 불러오고');
    resolve(Response.json({error:{code:'FORBIDDEN',message:'private-source-error'}},{status:403}));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent','사진을 볼 권한이 없습니다.');
    expect(screen.queryByText('private-source-error')).toBeNull();
    await userEvent.click(screen.getByRole('button',{name:'다시 시도'}));
    expect(await screen.findByText('원본 캡션')).toBeTruthy();
    expect(screen.getByRole('textbox',{name:'제목'})).toHaveProperty('value','수정 중인 제목');
  });
  it('keeps the caption visible when a thumbnail is no longer available',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(result)));
    render(<DocumentMedia resource="stories.rescue" id="wp:10" />);
    await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
    fireEvent.error(await screen.findByRole('img',{name:'구조 동물'}));
    expect(screen.getByText('사진을 확인할 수 없습니다.')).toBeTruthy();
    expect(screen.getByText('원본 캡션')).toBeTruthy();
  });
  it('remounts for a new document and starts its library at page one',async()=>{
    const first={...result,total:21,hasMore:true,items:Array.from({length:20},(_,n)=>({...result.items[0],id:n+3,caption:'사진 '+n,thumbnail:{...result.items[0]!.thumbnail,attachment:n+3},image:{...identity,attachment:n+3}}))};
    const second={...result,page:2,total:21,items:[{...result.items[0],caption:'나중 사진'}]};
    const next={...result,id:'wp:20',items:[{...result.items[0],caption:'다른 글 사진',thumbnail:{...result.items[0]!.thumbnail,id:'wp:20'},image:{...identity,id:'wp:20'}}]};
    const fetch=vi.fn().mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(second)).mockResolvedValueOnce(Response.json(next));vi.stubGlobal('fetch',fetch);
    const {rerender}=render(<DocumentMedia key="rescue:wp10" resource="stories.rescue" id="wp:10" />);
    await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
    await userEvent.click(await screen.findByRole('button',{name:'다음 사진'}));
    expect(await screen.findByText('나중 사진')).toBeTruthy();
    rerender(<DocumentMedia key="rescue:wp20" resource="stories.rescue" id="wp:20" />);
    expect(screen.queryByText('나중 사진')).toBeNull();
    expect(screen.getByRole('button',{name:'사진 목록'}).getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
    expect(await screen.findByText('다른 글 사진')).toBeTruthy();
    expect(fetch.mock.calls[2][0]).toContain('id=wp%3A20&page=1');
  });
  it('cancels a closed request and ignores a late response',async()=>{
    let resolve!:(r:Response)=>void;
    const fetch=vi.fn().mockImplementationOnce(()=>new Promise<Response>(r=>{resolve=r;})).mockResolvedValueOnce(Response.json({...result,items:[],total:0}));vi.stubGlobal('fetch',fetch);
    render(<DocumentMedia resource="stories.rescue" id="wp:10" />);
    const toggle=screen.getByRole('button',{name:'사진 목록'});
    await userEvent.click(toggle);const signal=fetch.mock.calls[0][1].signal;
    await userEvent.click(toggle);expect(signal.aborted).toBe(true);
    await userEvent.click(toggle);
    expect(await screen.findByText('저장된 사진이 없습니다.')).toBeTruthy();
    resolve(Response.json(result));
    await waitFor(()=>expect(screen.queryByText('원본 캡션')).toBeNull());
  });
});
