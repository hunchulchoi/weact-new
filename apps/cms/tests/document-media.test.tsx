import { describe,it,expect,vi,afterEach } from 'vitest';
import { render,screen,waitFor,cleanup,fireEvent,act } from '@testing-library/react';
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


function galleryPage(ids=[3,4,5],page=1,total=ids.length){return {...result,page,total,hasMore:page*20<total,items:ids.map(id=>{
 const uuid='01234567-89ab-cdef-0123-'+String(id).padStart(12,'0'),image={...identity,attachment:id,uuid,version:id};
 return {id,alt:'실제 ALT '+id,caption:'실제 캡션 '+id+'\n공백  유지',width:4,height:4,thumbnail:{...image,variant:'card_320'},image};
})};}
async function openGallery(){await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));await screen.findByText('실제 캡션 3 공백 유지');}
function galleryChoice(id:number){return screen.getByRole('checkbox',{name:new RegExp('^실제 캡션 '+id+'\\s+공백\\s+유지 갤러리 선택$')});}
const insertGallery=()=>screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'});
describe('CP183 current-page gallery selection order',()=>{
 it('passes original complete items in clicked order rather than library display order',async()=>{
  const data=galleryPage(),insert=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(data)));render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={insert}/>);await openGallery();
  await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));await userEvent.click(galleryChoice(4));await userEvent.click(insertGallery());
  expect(insert).toHaveBeenCalledTimes(1);expect(insert.mock.calls[0][0]).toEqual([data.items[2],data.items[0],data.items[1]]);expect(insert.mock.calls[0][1]).toMatch(/^[a-f0-9-]{36}$/);
 });
 it('announces selected Korean sequence numbers while preserving the visible library order',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(galleryPage())));render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={vi.fn()}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));
  expect(screen.getByText('현재 페이지에서 선택한 순서대로 갤러리에 넣습니다. (2~20장)')).toBeTruthy();expect(screen.getByText('현재 페이지에서 선택한 사진 2장')).toBeTruthy();
  for(const [id,order] of [[5,1],[3,2]]){const checkbox=galleryChoice(id),description=checkbox.getAttribute('aria-describedby');expect(description).toBeTruthy();expect(document.getElementById(description!)?.textContent).toBe('선택 순서 '+order+'번');}
  expect(galleryChoice(4).getAttribute('aria-describedby')).toBeNull();expect([...document.querySelectorAll('[data-media-attachment]')].map(item=>item.getAttribute('data-media-attachment'))).toEqual(['3','4','5']);
 });
 it('renumbers removed choices and appends reselected photographs to the end',async()=>{
  const data=galleryPage(),insert=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(data)));render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={insert}/>);await openGallery();for(const id of [5,3,4])await userEvent.click(galleryChoice(id));await userEvent.click(galleryChoice(3));expect(galleryChoice(3)).toHaveProperty('checked',false);expect(document.getElementById(galleryChoice(4).getAttribute('aria-describedby')!)?.textContent).toBe('선택 순서 2번');await userEvent.click(galleryChoice(3));await userEvent.click(insertGallery());expect(insert.mock.calls[0][0]).toEqual([data.items[2],data.items[1],data.items[0]]);
 });
 it('supports keyboard order selection and keeps the2..20 bounds',async()=>{
  const insert=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(galleryPage())));render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={insert}/>);await openGallery();expect(insertGallery()).toHaveProperty('disabled',true);galleryChoice(5).focus();await userEvent.keyboard('[Space]');expect(insertGallery()).toHaveProperty('disabled',true);galleryChoice(3).focus();await userEvent.keyboard('[Space]');expect(insertGallery()).toHaveProperty('disabled',false);await userEvent.click(insertGallery());expect(insert.mock.calls[0][0].map((item:any)=>item.id)).toEqual([5,3]);
 });
 it('preserves all20 asset identities and values when selecting an entire page in reverse order',async()=>{
  const data=galleryPage(Array.from({length:20},(_,i)=>i+3)),insert=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(data)));render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={insert}/>);await openGallery();for(const item of [...data.items].reverse())await userEvent.click(galleryChoice(item.id));expect(insertGallery()).toHaveProperty('disabled',false);await userEvent.click(insertGallery());expect(insert.mock.calls[0][0]).toEqual([...data.items].reverse());expect(new Set(insert.mock.calls[0][0].map((item:any)=>item.id)).size).toBe(20);
 });
 it('clears private selected order when edit enablement is revoked and does not resurrect it',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(galleryPage())));const insert=vi.fn(),props={resource:identity.resource,id:identity.id,onInsertGallery:insert},view=render(<DocumentMedia {...props} enabled/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));view.rerender(<DocumentMedia {...props} enabled={false}/>);expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.queryByRole('button',{name:'선택한 사진을 갤러리로 넣기'})).toBeNull();view.rerender(<DocumentMedia {...props} enabled/>);expect(galleryChoice(3)).toHaveProperty('checked',false);expect(galleryChoice(5)).toHaveProperty('checked',false);expect(insertGallery()).toHaveProperty('disabled',true);expect(insert).not.toHaveBeenCalled();
 });
 it('clears choices when gallery insertion is removed, without changing single-photo capabilities',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(galleryPage())));const gallery=vi.fn(),insert=vi.fn(),props={resource:identity.resource,id:identity.id,enabled:true,onInsert:insert},view=render(<DocumentMedia {...props} onInsertGallery={gallery}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));view.rerender(<DocumentMedia {...props}/>);expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getAllByRole('button',{name:'본문에 넣기'})).toHaveLength(3);view.rerender(<DocumentMedia {...props} onInsertGallery={gallery}/>);expect(insertGallery()).toHaveProperty('disabled',true);
 });
 it('does not combine choices from different pages and clears the order during a new query',async()=>{
  let resolve!:(response:Response)=>void;const first=galleryPage([3,4,5],1,21),second=galleryPage([6,7],2,21),fetch=vi.fn().mockResolvedValueOnce(Response.json(first)).mockImplementationOnce(()=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetch);render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={vi.fn()}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));await userEvent.click(screen.getByRole('button',{name:'다음 사진'}));expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.queryByRole('button',{name:'선택한 사진을 갤러리로 넣기'})).toBeNull();await act(async()=>resolve(Response.json(second)));expect(await screen.findByText('실제 캡션 6 공백 유지')).toBeTruthy();expect(galleryChoice(6)).toHaveProperty('checked',false);expect(insertGallery()).toHaveProperty('disabled',true);
 });
 it('remounts immediately on owner changes and starts a fresh page with no choices',async()=>{
  const data=galleryPage(),next={...galleryPage(),id:'wp:20',items:galleryPage().items.map(item=>({...item,image:{...item.image,id:'wp:20'},thumbnail:{...item.thumbnail,id:'wp:20'}}))},fetch=vi.fn().mockResolvedValueOnce(Response.json(data)).mockResolvedValueOnce(Response.json(next));vi.stubGlobal('fetch',fetch);const props={resource:identity.resource,enabled:true,onInsertGallery:vi.fn()},view=render(<DocumentMedia {...props} id={identity.id}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));view.rerender(<DocumentMedia {...props} id="wp:20"/>);expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getByRole('button',{name:'사진 목록'}).getAttribute('aria-expanded')).toBe('false');await openGallery();expect(insertGallery()).toHaveProperty('disabled',true);expect(galleryChoice(5)).toHaveProperty('checked',false);
 });
 it('clears order after close/reopen and ignores the previous owner response during requery',async()=>{
  const data=galleryPage(),fetch=vi.fn().mockResolvedValueOnce(Response.json(data)).mockResolvedValueOnce(Response.json(data));vi.stubGlobal('fetch',fetch);render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={vi.fn()}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));await openGallery();expect(galleryChoice(5)).toHaveProperty('checked',false);expect(insertGallery()).toHaveProperty('disabled',true);
 });
 it('rejects ambiguous duplicate assets in the current page rather than inserting duplicates',async()=>{
  const data=galleryPage();data.items=[data.items[0],data.items[0]];vi.stubGlobal('fetch',vi.fn(async()=>Response.json(data)));render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={vi.fn()}/>);await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','사진을 불러올 수 없습니다. 다시 시도해 주세요.');expect(screen.queryByRole('checkbox')).toBeNull();
 });
});

it('clears selection on resource changes even when the WordPress owner ID stays the same',async()=>{
 const data=galleryPage(),next={...galleryPage(),resource:'stories.press',items:galleryPage().items.map(item=>({...item,image:{...item.image,resource:'stories.press'},thumbnail:{...item.thumbnail,resource:'stories.press'}}))},fetch=vi.fn().mockResolvedValueOnce(Response.json(data)).mockResolvedValueOnce(Response.json(next));vi.stubGlobal('fetch',fetch);
 const insert=vi.fn(),view=render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={insert}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));view.rerender(<DocumentMedia resource="stories.press" id={identity.id} enabled onInsertGallery={insert}/>);expect(screen.queryByRole('checkbox')).toBeNull();await openGallery();expect(insertGallery()).toHaveProperty('disabled',true);expect(galleryChoice(5)).toHaveProperty('checked',false);expect(fetch.mock.calls[1][0]).toContain('resource=stories.press');expect(insert).not.toHaveBeenCalled();
});
it('discards selected order after an authority-denied page fetch and retries with no stale choices',async()=>{
 const first=galleryPage([3,4,5],1,21),second=galleryPage([3,4],2,21),fetch=vi.fn().mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json({error:{code:'FORBIDDEN',message:'PRIVATE'}},{status:403})).mockResolvedValueOnce(Response.json(second));vi.stubGlobal('fetch',fetch);const insert=vi.fn();render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={insert}/>);await openGallery();await userEvent.click(galleryChoice(5));await userEvent.click(galleryChoice(3));await userEvent.click(screen.getByRole('button',{name:'다음 사진'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','사진을 볼 권한이 없습니다.');expect(screen.queryByRole('checkbox')).toBeNull();await userEvent.click(screen.getByRole('button',{name:'다시 시도'}));expect(await screen.findByText('실제 캡션 3 공백 유지')).toBeTruthy();expect(galleryChoice(3)).toHaveProperty('checked',false);expect(insertGallery()).toHaveProperty('disabled',true);expect(insert).not.toHaveBeenCalled();expect(document.body.textContent).not.toContain('PRIVATE');
});
it('does not select foreign or unusable assets and leaves single-photo and featured actions unchanged',async()=>{
 const data=galleryPage([3,4]);data.items[1]={...data.items[1],image:{...data.items[1].image,id:'wp:999'}};vi.stubGlobal('fetch',vi.fn(async()=>Response.json(data)));const gallery=vi.fn(),insert=vi.fn(),featured=vi.fn();render(<DocumentMedia resource={identity.resource} id={identity.id} enabled onInsertGallery={gallery} onInsert={insert} onFeatured={featured}/>);await openGallery();expect(screen.getAllByRole('checkbox')).toHaveLength(1);await userEvent.click(galleryChoice(3));expect(insertGallery()).toHaveProperty('disabled',true);await userEvent.click(screen.getByRole('button',{name:'본문에 넣기'}));await userEvent.click(screen.getByRole('button',{name:'대표 사진으로 선택'}));expect(insert.mock.calls[0][0]).toEqual(data.items[0]);expect(featured.mock.calls[0][0]).toEqual(data.items[0]);expect(gallery).not.toHaveBeenCalled();
});
