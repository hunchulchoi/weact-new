import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlogEditor } from '../src/components/blog-editor';
import { PendingMediaUploads } from '../src/components/PendingMediaUploads';
import type { EditorDocument, EditorSaveInput } from '../src/contracts/cms';
import type { CmsMediaLibraryItem } from '../src/contracts/media-library';
const identity={resource:'stories.rescue',id:'wp:10',attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};
const asset:CmsMediaLibraryItem={id:3,alt:'구조 동물',caption:'치료 소식',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
const doc:EditorDocument={id:identity.id,resource:identity.resource,source:'wordpress',sourceId:10,publicId:null,title:'원래 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('photo editor identity and controls',()=>{
  it('inserts each token once, edits alt/caption as plain text, and retains exact identity after a failed save',async()=>{
    const save=vi.fn(async(_input:EditorSaveInput)=>{throw new Error('private error');});const consumed=vi.fn();const view=render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'photo-1',asset}} onPhotoInserted={consumed}/>);
    await waitFor(()=>expect(document.querySelector('.ProseMirror figure[data-weact-photo="1"]')).toBeTruthy());expect(consumed).toHaveBeenCalledWith('photo-1');
    view.rerender(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'photo-1',asset}} onPhotoInserted={consumed}/>);expect(document.querySelectorAll('.ProseMirror figure[data-weact-photo]')).toHaveLength(1);
    await userEvent.clear(screen.getByLabelText('사진 대체 텍스트'));await userEvent.type(screen.getByLabelText('사진 대체 텍스트'),'치료 동물 < &');
    await userEvent.click(screen.getByRole('button',{name:'대체 텍스트 적용'}));
    await userEvent.clear(screen.getByLabelText('사진 설명'));await userEvent.type(screen.getByLabelText('사진 설명'),'새 설명 <script>안내</script>');
    await userEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));
    await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
    const payload=save.mock.calls[0]![0];const dom=new DOMParser().parseFromString(payload.html,'text/html');const figure=dom.querySelector('figure')!;
    expect(figure.getAttribute('data-attachment')).toBe('3');expect(figure.getAttribute('data-uuid')).toBe(identity.uuid);expect(figure.querySelector('img')!.getAttribute('alt')).toBe('치료 동물 < &');expect(figure.querySelector('figcaption')!.textContent).toBe('새 설명 <script>안내</script>');expect(figure.querySelector('script')).toBeNull();expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','새 설명 <script>안내</script>');
  });
  it('offers photo move/remove controls and keeps prose and captions in the right order',async()=>{
    const second={...asset,id:4,image:{...asset.image,attachment:4},thumbnail:{...asset.thumbnail,attachment:4},caption:'둘째 설명'};const view=render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset}}/>);
    await screen.findByLabelText('사진 설명');view.rerender(<BlogEditor initialDocument={doc} photoToInsert={{token:'two',asset:second}}/>);await waitFor(()=>expect(document.querySelectorAll('.ProseMirror figure')).toHaveLength(2));
    await userEvent.click(screen.getByRole('button',{name:'사진 위로'}));expect([...document.querySelectorAll('.ProseMirror figure')].map(e=>e.getAttribute('data-attachment'))).toEqual(['4','3']);
    await userEvent.click(screen.getByRole('button',{name:'사진 아래로'}));expect([...document.querySelectorAll('.ProseMirror figure')].map(e=>e.getAttribute('data-attachment'))).toEqual(['3','4']);
    await userEvent.click(screen.getByRole('button',{name:'사진 삭제'}));expect(document.querySelectorAll('.ProseMirror figure')).toHaveLength(1);expect(document.querySelector('.ProseMirror')?.textContent).toContain('기존 본문');
  });
  it('keeps changes made during a save and never remounts or duplicates the photo after a version update',async()=>{
    let finish!:(document:EditorDocument)=>void;const save=vi.fn((_input:EditorSaveInput)=>new Promise<EditorDocument>(resolve=>{finish=resolve;}));const view=render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'one',asset}}/>);await screen.findByLabelText('사진 설명');await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));
    expect(screen.getByLabelText('사진 설명')).toHaveProperty('disabled',true);fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'저장 중 추가 설명'}});expect(screen.getByLabelText('사진 설명')).toHaveProperty('value',asset.caption);expect(save.mock.calls[0]![0].html).not.toContain('저장 중 추가 설명');
    fireEvent.change(screen.getByLabelText('제목'),{target:{value:'저장 중 유지한 제목'}});
    const saved={...doc,version:'sha256:'+'c'.repeat(64),html:save.mock.calls[0]![0].html};await act(async()=>finish(saved));view.rerender(<BlogEditor initialDocument={saved} onSave={save} photoToInsert={{token:'one',asset}}/>);
    expect(screen.getByLabelText('제목')).toHaveProperty('value','저장 중 유지한 제목');expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
    fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'저장 중 추가 설명'}});await userEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));
    expect(document.querySelectorAll('.ProseMirror figure')).toHaveLength(1);expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','저장 중 추가 설명');expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
  });
  it('does not insert photos into read-only or unapproved owner content',async()=>{
    const consumed=vi.fn();const view=render(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}} photoToInsert={{token:'one',asset}} onPhotoInserted={consumed}/>);expect(document.querySelector('.ProseMirror')).toBeNull();expect(consumed).not.toHaveBeenCalled();
    view.rerender(<BlogEditor initialDocument={doc} photoToInsert={{token:'bad',asset:{...asset,image:{...asset.image,id:'wp:11'}}}} onPhotoInserted={consumed}/>);await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('사진'));expect(document.querySelector('.ProseMirror figure')).toBeNull();expect(consumed).not.toHaveBeenCalled();
  });
  it('defers an incoming photo during IME composition until composition ends',async()=>{
    const consumed=vi.fn();const view=render(<BlogEditor initialDocument={doc} onPhotoInserted={consumed}/>);
    await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());
    fireEvent.compositionStart(document.querySelector('.ProseMirror')!);
    view.rerender(<BlogEditor initialDocument={doc} photoToInsert={{token:'ime',asset}} onPhotoInserted={consumed}/>);
    expect(document.querySelector('.ProseMirror figure')).toBeNull();expect(consumed).not.toHaveBeenCalled();
    fireEvent.compositionEnd(document.querySelector('.ProseMirror')!);
    await waitFor(()=>expect(consumed).toHaveBeenCalledWith('ime'));expect(document.querySelectorAll('.ProseMirror figure')).toHaveLength(1);
  });
  it('defers an incoming photo during a save and resumes after failure',async()=>{
    let reject!:(error:Error)=>void;const save=vi.fn(()=>new Promise<EditorDocument>((_resolve,no)=>{reject=no;}));const consumed=vi.fn();
    const view=render(<BlogEditor initialDocument={doc} onSave={save} onPhotoInserted={consumed}/>);
    await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));
    view.rerender(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'busy',asset}} onPhotoInserted={consumed}/>);
    expect(document.querySelector('.ProseMirror figure')).toBeNull();expect(consumed).not.toHaveBeenCalled();
    await act(async()=>reject(new Error('failed')));await waitFor(()=>expect(consumed).toHaveBeenCalledWith('busy'));expect(document.querySelectorAll('.ProseMirror figure')).toHaveLength(1);
  });
  it('does not resume an old-version insertion when a successful save changed the receipt version',async()=>{
    let finish!:(saved:EditorDocument)=>void;const save=vi.fn(()=>new Promise<EditorDocument>(resolve=>{finish=resolve;}));const consumed=vi.fn();
    const view=render(<BlogEditor initialDocument={doc} onSave={save} onPhotoInserted={consumed}/>);
    await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));
    view.rerender(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'old',asset,version:doc.version}} onPhotoInserted={consumed}/>);
    await act(async()=>finish({...doc,version:'sha256:'+'c'.repeat(64)}));
    expect(document.querySelector('.ProseMirror figure')).toBeNull();expect(consumed).not.toHaveBeenCalled();expect(screen.getByRole('status').textContent).toContain('사진을 다시 선택');
  });
  it('inserts after a containing top-level block and refuses control characters while composing',async()=>{
    const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));
    render(<BlogEditor initialDocument={{...doc,html:'<ul><li><p>목록 본문</p></li></ul>'}} onSave={save} photoToInsert={{token:'nested',asset}}/>);
    const caption=await screen.findByLabelText('사진 설명');expect(document.querySelector('.ProseMirror')?.children[1]?.tagName).toBe('FIGURE');
    fireEvent.compositionStart(caption);expect(screen.getByRole('button',{name:'임시 저장'})).toHaveProperty('disabled',true);fireEvent.compositionEnd(caption);
    const invalid='bad'+String.fromCharCode(0);fireEvent.change(caption,{target:{value:invalid}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));expect(caption).toHaveProperty('value',invalid);expect(document.querySelector('.ProseMirror figcaption')?.textContent).toBe(asset.caption);expect(screen.getByRole('alert').textContent).toContain('4,000자');expect(document.querySelector('.ProseMirror')?.textContent).toContain('목록 본문');
    for(const value of ['bad\ud800','[gallery]','[/caption]']) {fireEvent.change(caption,{target:{value}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));expect(caption).toHaveProperty('value',value);expect(document.querySelector('.ProseMirror figcaption')?.textContent).toBe(asset.caption);expect(screen.getByRole('alert').textContent).toContain('4,000자');}
    fireEvent.click(screen.getByRole('button',{name:'사진 설명 편집 취소'}));expect(caption).toHaveProperty('value',asset.caption);
    const alt=screen.getByLabelText('사진 대체 텍스트');
    for(const value of ['bad\udfff','[gallery]']) {fireEvent.change(alt,{target:{value}});fireEvent.click(screen.getByRole('button',{name:'대체 텍스트 적용'}));expect(alt).toHaveProperty('value',value);expect(document.querySelector('.ProseMirror img')?.getAttribute('alt')).toBe(asset.alt);expect(screen.getByRole('alert').textContent).toContain('2,000자');}
  });
  it('waits for acknowledged insertion and retains pending upload identity after a document version change',async()=>{
    const onInsert=vi.fn();let mutationId='';vi.stubGlobal('fetch',vi.fn(async(url:string)=>{const p=new URL(url,'https://cms.example.test').searchParams;mutationId=p.get('mutationId')!;return Response.json({resource:doc.resource,id:doc.id,mutationId,expiresAt:Date.now()+900000,pending:true,asset});}));const view=render(<PendingMediaUploads resource={doc.resource} id={doc.id} version={doc.version} enabled onInsert={onInsert} insertedTokens={[]}/>);
    await userEvent.upload(screen.getByLabelText('사진 파일 선택'),new File([new Uint8Array(12)],'사진.png',{type:'image/png'}));await userEvent.click(await screen.findByRole('button',{name:'본문에 넣기'}));expect(onInsert).toHaveBeenCalledWith(asset,mutationId,expect.objectContaining({query:{resource:doc.resource,id:doc.id,version:doc.version,mutationId},result:expect.objectContaining({resource:doc.resource,id:doc.id,mutationId,pending:true,asset})}));expect(screen.getByRole('button',{name:'본문에 넣기'})).toHaveProperty('disabled',false);
    view.rerender(<PendingMediaUploads resource={doc.resource} id={doc.id} version={'sha256:'+'d'.repeat(64)} enabled onInsert={onInsert} insertedTokens={[mutationId]}/>);expect(screen.getByText('사진.png')).toBeTruthy();expect(screen.getByRole('button',{name:'본문에 넣음'})).toHaveProperty('disabled',true);
  });
  it('retains stale successful files but disables unacknowledged insertion after a version change',async()=>{
    const onInsert=vi.fn();vi.stubGlobal('fetch',vi.fn(async(url:string)=>{const p=new URL(url,'https://cms.example.test').searchParams;return Response.json({resource:doc.resource,id:doc.id,mutationId:p.get('mutationId'),expiresAt:Date.now()+900000,pending:true,asset});}));
    const view=render(<PendingMediaUploads resource={doc.resource} id={doc.id} version={doc.version} enabled onInsert={onInsert}/>);
    await userEvent.upload(screen.getByLabelText('사진 파일 선택'),new File([new Uint8Array(12)],'이전사진.png',{type:'image/png'}));await screen.findByRole('button',{name:'본문에 넣기'});
    view.rerender(<PendingMediaUploads resource={doc.resource} id={doc.id} version={'sha256:'+'d'.repeat(64)} enabled onInsert={onInsert}/>);
    expect(screen.getByRole('button',{name:'본문에 넣기'})).toHaveProperty('disabled',true);expect(screen.getByText(/사진을 다시 선택/)).toBeTruthy();expect(screen.getByText('이전사진.png')).toBeTruthy();expect(onInsert).not.toHaveBeenCalled();
  });
});
