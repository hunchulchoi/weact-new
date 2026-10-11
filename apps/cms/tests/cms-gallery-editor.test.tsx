import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {BlogEditor} from '../src/components/blog-editor';
import {PendingMediaUploads} from '../src/components/PendingMediaUploads';
import {DocumentMedia} from '../src/components/document-media';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
import type {CmsMediaLibraryItem} from '../src/contracts/media-library';
const owner={resource:'stories.rescue',id:'wp:10'};
function asset(id:number):CmsMediaLibraryItem {const base={...owner,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'사진 '+id,caption:'설명 '+id,width:640,height:480,thumbnail:{...base,variant:'card_320'},image:{...base,variant:'detail_960'}};}
const doc:EditorDocument={...owner,source:'wordpress',sourceId:10,publicId:null,title:'초안',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it('preserves featured media unless changed, supports select/clear, and keeps failures dirty',async()=>{
 const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));const ack=vi.fn();const view=render(<BlogEditor initialDocument={{...doc,featuredPhoto:asset(3)}} onSave={save} onFeaturedSelected={ack}/>);
 await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save.mock.calls[0]![0]).not.toHaveProperty('featuredMedia');
 view.rerender(<BlogEditor initialDocument={doc} onSave={save} featuredToSelect={{token:'select',asset:asset(4)}} onFeaturedSelected={ack}/>);await waitFor(()=>expect(ack).toHaveBeenCalledWith('select'));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save.mock.calls[1]![0].featuredMedia).toEqual(asset(4).image);
 await userEvent.click(screen.getByRole('button',{name:'대표 사진 해제'}));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save.mock.calls[2]![0].featuredMedia).toBeNull();
 const fail=vi.fn(async()=>{throw new Error('fail');});view.rerender(<BlogEditor initialDocument={doc} onSave={fail} featuredToSelect={{token:'retry',asset:asset(3)}}/>);await waitFor(()=>expect(screen.getByRole('button',{name:'대표 사진 해제'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(fail).toHaveBeenCalled());expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');expect(screen.getByRole('region',{name:'대표 사진'}).querySelector('img')?.getAttribute('src')).toContain('attachment=3');
});
it('inserts a gallery once, edits individual photos, reorders, and dissolves the last pair safely',async()=>{
 const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));const ack=vi.fn();const request={token:'gallery',assets:[asset(3),asset(4)]};const view=render(<BlogEditor initialDocument={doc} onSave={save} galleryToInsert={request} onGalleryInserted={ack}/>);
 await waitFor(()=>expect(document.querySelectorAll('.ProseMirror [data-weact-gallery] figure')).toHaveLength(2));expect(ack).toHaveBeenCalledWith('gallery');
 view.rerender(<BlogEditor initialDocument={doc} onSave={save} galleryToInsert={{...request}} onGalleryInserted={ack}/>);expect(document.querySelectorAll('.ProseMirror [data-weact-gallery]')).toHaveLength(1);
 expect(screen.getByRole('region',{name:'갤러리 사진 순서'}).textContent).toContain('2장 중 1번째');fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'새 갤러리 설명'}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));await userEvent.click(screen.getByRole('button',{name:'다음 위치로 이동'}));expect([...document.querySelectorAll('.ProseMirror figure')].map(n=>n.getAttribute('data-attachment'))).toEqual(['4','3']);expect(screen.getByRole('region',{name:'갤러리 사진 순서'}).textContent).toContain('2장 중 2번째');
 await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save.mock.calls[0]![0].html).toContain('<div data-weact-gallery="1">');expect(save.mock.calls[0]![0].html).toContain('<figcaption>새 갤러리 설명</figcaption>');
 await userEvent.click(screen.getByRole('button',{name:'사진 삭제'}));expect(document.querySelector('.ProseMirror [data-weact-gallery]')).toBeNull();expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('4');expect(document.querySelector('.ProseMirror')?.textContent).toContain('기존 본문');
});
it('defers gallery and featured requests during composition, and rejects stale or foreign requests',async()=>{
 const galleryAck=vi.fn(),featuredAck=vi.fn();const view=render(<BlogEditor initialDocument={doc}/>);await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());fireEvent.compositionStart(document.querySelector('.ProseMirror')!);
 view.rerender(<BlogEditor initialDocument={doc} galleryToInsert={{token:'gallery',assets:[asset(3),asset(4)],version:doc.version}} featuredToSelect={{token:'featured',asset:asset(3),version:doc.version}} onGalleryInserted={galleryAck} onFeaturedSelected={featuredAck}/>);
 expect(galleryAck).not.toHaveBeenCalled();expect(featuredAck).not.toHaveBeenCalled();fireEvent.compositionEnd(document.querySelector('.ProseMirror')!);await waitFor(()=>expect(galleryAck).toHaveBeenCalled());expect(featuredAck).toHaveBeenCalled();
 view.rerender(<BlogEditor initialDocument={doc} galleryToInsert={{token:'stale',assets:[asset(3),asset(4)],version:'sha256:'+'f'.repeat(64)}} featuredToSelect={{token:'foreign',asset:{...asset(4),image:{...asset(4).image,id:'wp:11'}}}} onGalleryInserted={galleryAck} onFeaturedSelected={featuredAck}/>);
 expect(galleryAck).toHaveBeenCalledTimes(1);expect(featuredAck).toHaveBeenCalledTimes(1);expect(document.querySelectorAll('.ProseMirror [data-weact-gallery]')).toHaveLength(1);
});
it('adds featured and multi-gallery controls to successful uploads, preserving original mutation identities and stale gating',async()=>{
 const featured=vi.fn(),gallery=vi.fn();let next=3;vi.stubGlobal('fetch',vi.fn(async(url:string)=>{const q=new URL(url,'https://cms.example.test').searchParams;return Response.json({...owner,mutationId:q.get('mutationId'),expiresAt:Date.now()+900000,pending:true,asset:asset(next++)});}));
 const view=render(<PendingMediaUploads {...owner} version={doc.version} enabled onFeatured={featured} onInsertGallery={gallery}/>);
 await userEvent.upload(screen.getByLabelText('사진 파일 선택'),[new File([new Uint8Array(12)],'첫.png',{type:'image/png'}),new File([new Uint8Array(12)],'둘.png',{type:'image/png'})]);
 await waitFor(()=>expect(screen.getAllByRole('button',{name:'대표 사진으로 선택'})).toHaveLength(2));await userEvent.click(screen.getAllByRole('button',{name:'대표 사진으로 선택'})[0]!);expect(featured.mock.calls[0]![0]).toEqual(asset(3));
 const choices=screen.getAllByRole('checkbox');await userEvent.click(choices[0]!);await userEvent.click(choices[1]!);await userEvent.click(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));expect(gallery.mock.calls[0]![0]).toEqual([asset(3),asset(4)]);
 view.rerender(<PendingMediaUploads {...owner} version={'sha256:'+'c'.repeat(64)} enabled onFeatured={featured} onInsertGallery={gallery}/>);expect(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'})).toHaveProperty('disabled',true);expect(screen.getAllByRole('button',{name:'대표 사진으로 선택'})[0]).toHaveProperty('disabled',true);
});
it('offers existing-library photo, featured and gallery selection only when editing is enabled',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...owner,items:[asset(3),asset(4)],page:1,perPage:20,total:2,hasMore:false})));const insert=vi.fn(),featured=vi.fn(),gallery=vi.fn();const view=render(<DocumentMedia {...owner} enabled onInsert={insert} onFeatured={featured} onInsertGallery={gallery}/>);
 await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));await waitFor(()=>expect(screen.getAllByRole('button',{name:'본문에 넣기'})).toHaveLength(2));await userEvent.click(screen.getAllByRole('button',{name:'본문에 넣기'})[0]!);expect(insert.mock.calls[0]![0]).toEqual(asset(3));await userEvent.click(screen.getAllByRole('button',{name:'대표 사진으로 선택'})[1]!);expect(featured.mock.calls[0]![0]).toEqual(asset(4));
 for(const checkbox of screen.getAllByRole('checkbox'))await userEvent.click(checkbox);await userEvent.click(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));expect(gallery.mock.calls[0]![0]).toEqual([asset(3),asset(4)]);
 view.rerender(<DocumentMedia {...owner} enabled={false} onInsert={insert} onFeatured={featured} onInsertGallery={gallery}/>);expect(screen.queryByRole('button',{name:'본문에 넣기'})).toBeNull();expect(screen.queryByRole('checkbox')).toBeNull();
});
it('retains featured and caption changes made while an earlier save is in flight',async()=>{
 let finish!:(saved:EditorDocument)=>void;const save=vi.fn((input:EditorSaveInput)=>new Promise<EditorDocument>(resolve=>{finish=resolve;}));const view=render(<BlogEditor initialDocument={doc} onSave={save} featuredToSelect={{token:'first',asset:asset(3)}}/>);
 await waitFor(()=>expect(screen.getByRole('button',{name:'대표 사진 해제'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));view.rerender(<BlogEditor initialDocument={doc} onSave={save} featuredToSelect={{token:'next',asset:asset(4)}}/>);await act(async()=>finish({...doc,featuredPhoto:asset(3),version:'sha256:'+'c'.repeat(64)}));
 await waitFor(()=>expect(screen.getByRole('region',{name:'대표 사진'}).querySelector('img')?.getAttribute('src')).toContain('attachment=4'));expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
});
it('does not render a foreign document featured thumbnail or caption',()=>{
 render(<BlogEditor initialDocument={{...doc,featuredPhoto:{...asset(3),caption:'비공개 다른 글 사진',image:{...asset(3).image,id:'wp:11'},thumbnail:{...asset(3).thumbnail,id:'wp:11'}}}}/>);
 const region=screen.getByRole('region',{name:'대표 사진'});expect(region.querySelector('img')).toBeNull();expect(region.textContent).not.toContain('비공개 다른 글 사진');
});
