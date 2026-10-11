import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {AuthenticatedWorkspace} from '@/components/authenticated-workspace';
import {cmsPhotoAttrsFromAsset} from '@/lib/editor/cms-photo';
import {buildExtensions} from '@/lib/editor/extensions';
import {Editor} from '@tiptap/core';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
import {BlogEditor} from '@/components/blog-editor';
import type {CmsResource,EditorDocument,EditorSaveInput} from '@/contracts/cms';
const holder=vi.hoisted(()=>({editor:null as import('@tiptap/core').Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};});
const operations={view:true,create:false,edit:true,delete:false};
const resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'소식',publicUrl:null,operations,bulkPublication:false};
const base:EditorDocument={id:'wp:10',source:'wordpress',sourceId:10,publicId:'a1421946-9047-4c01-b648-994433365967',resource:resource.id,title:'가져온 원문 제목',status:'draft',category:'rescue',author:'원래 작성자',createdAt:'2020-01-01T00:00:00Z',modifiedAt:'2026-10-10T00:00:00Z',publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,compatibility:{editable:true,warnings:[]},html:'<p>현재 원문</p>',featuredPhoto:null};
const ordinary={...base,editingScope:'save-only' as const};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();holder.editor=null;});
describe('ordinary CMS title/body save-only UI',()=>{
 it('opens the editable title/body without opening the upload queue or toolbar upload picker',async()=>{
  vi.stubGlobal('fetch',vi.fn());render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={null} initialDocument={ordinary}/>);
  await waitFor(()=>expect(screen.getByRole('toolbar',{name:'서식 도구'})).toBeTruthy());
  expect(screen.getByRole('textbox',{name:'제목'})).toHaveProperty('value',base.title);
  expect(screen.queryByLabelText('사진 파일 선택')).toBeNull();
  const toolbar=within(screen.getByRole('toolbar',{name:'서식 도구'}));expect(toolbar.getByRole('button',{name:'사진'})).toHaveProperty('disabled',true);expect(toolbar.getByRole('button',{name:'갤러리'})).toHaveProperty('disabled',true);
  expect(fetch).not.toHaveBeenCalled();
 });
 it('offers a status-preserving save instead of draft/publish mutation controls',async()=>{
  const save=vi.fn(async(input:EditorSaveInput)=>({...ordinary,title:input.title,html:input.html,version:'sha256:'+'b'.repeat(64)}));
  render(<BlogEditor initialDocument={{...ordinary,lifecycle:{publish:true,unpublish:true}}} allowPublish onSave={save}/>);
  await waitFor(()=>expect(screen.getByRole('toolbar',{name:'서식 도구'})).toBeTruthy());
  expect(screen.queryByRole('button',{name:'임시 저장'})).toBeNull();expect(screen.queryByRole('button',{name:'게시'})).toBeNull();
  fireEvent.change(screen.getByRole('textbox',{name:'제목'}),{target:{value:'수정한 제목'}});fireEvent.click(screen.getByRole('button',{name:'저장'}));
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0]![0]).toMatchObject({id:base.id,resource:base.resource,version:base.version,title:'수정한 제목',intent:'save'});expect(save.mock.calls[0]![0]).not.toHaveProperty('featuredMedia');
 });
});

const nextVersion='sha256:'+'b'.repeat(64);
function workspace(doc:EditorDocument=ordinary,actor='운영자'){return <AuthenticatedWorkspace actorLabel={actor} resources={[resource]} initialResourceId={resource.id} initialPage={null} initialDocument={doc}/>;}
async function ready(){await waitFor(()=>expect(holder.editor?.isDestroyed).toBe(false));await screen.findByRole('toolbar',{name:'서식 도구'});}
it.each(['draft','publish'] as const)('saves edited title and table body once while preserving %s and original metadata',async status=>{
 const doc={...ordinary,status,publishedAt:status==='publish'?'2020-01-02T00:00:00Z':null};const requests:Array<Record<string,unknown>>=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{expect(path).toBe('/api/cms/save');const body=JSON.parse(init!.body as string);requests.push(body);return Response.json({...doc,title:body.title,html:body.html,version:nextVersion});}));render(workspace(doc));await ready();
 fireEvent.change(screen.getByLabelText('제목'),{target:{value:'수정한 제목'}});await act(async()=>{holder.editor!.commands.setContent('<p>수정한 본문</p><table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p>표 내용</p></td></tr></tbody></table>');});
 fireEvent.click(screen.getByRole('button',{name:'저장'}));await screen.findByText('저장했습니다.');expect(requests).toHaveLength(1);expect(requests[0]).toMatchObject({id:doc.id,resource:doc.resource,version:doc.version,category:doc.category,intent:'save',title:'수정한 제목'});expect(requests[0]!.html).toContain('표 내용');expect(requests[0]).not.toHaveProperty('featuredMedia');expect(screen.queryByLabelText('사진 파일 선택')).toBeNull();expect(screen.queryByRole('button',{name:'임시 저장'})).toBeNull();
});
it('hides lifecycle and library controls even when unrelated grants remain true, and keeps preview and revision reads',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({contentId:ordinary.id,version:ordinary.version,canRestore:true,items:[{id:99,parentId:10,title:'이전 제목',modifiedAt:null,revisionVersion:nextVersion,status:'draft',restorable:true}]})));
 render(workspace({...ordinary,lifecycle:{publish:true,unpublish:true},trash:{trash:true,untrash:true},visibility:{private:true,draft:true,schedule:true,cancelSchedule:true}}));await ready();
 for(const name of ['휴지통으로 이동','비공개로 전환','예약 게시','사진 목록','사진 업로드'])expect(screen.queryByRole('button',{name})).toBeNull();expect(screen.getByRole('button',{name:'미리보기'})).toHaveProperty('disabled',false);
 fireEvent.click(screen.getByRole('button',{name:'수정 이력'}));await screen.findByText('이전 제목');expect(screen.queryByRole('button',{name:'이 이력으로 복원'})).toBeNull();expect(fetch).toHaveBeenCalledTimes(1);
});
it.each(['scope','status','author','date','featured'] as const)('rejects a successful response changing %s without unlocking the editor',async field=>{
 const changed={...ordinary,title:'서버 응답',version:nextVersion,...(field==='scope'?{editingScope:undefined}:field==='status'?{status:'publish' as const}:field==='author'?{author:'다른 작성자'}:field==='date'?{createdAt:'2026-10-11T00:00:00Z'}:{featuredPhoto:{unexpected:true}})};
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json(changed)));render(workspace());await ready();fireEvent.change(screen.getByLabelText('제목'),{target:{value:'보존할 입력'}});fireEvent.click(screen.getByRole('button',{name:'저장'}));await screen.findByText('처리하지 못했습니다. 잠시 후 다시 시도해 주세요. 입력은 그대로 유지됩니다.');expect(screen.getByLabelText('제목')).toHaveProperty('value','보존할 입력');expect(screen.queryByLabelText('사진 파일 선택')).toBeNull();expect(screen.queryByRole('button',{name:'임시 저장'})).toBeNull();
});
it('blocks save while composing or inert and prevents repeated saves while awaiting the current owner',async()=>{
 let finish!:(r:Response)=>void;const fetcher=vi.fn(()=>new Promise<Response>(resolve=>finish=resolve));vi.stubGlobal('fetch',fetcher);const view=render(workspace());await ready();
 const title=screen.getByLabelText('제목');fireEvent.compositionStart(title);fireEvent.click(screen.getByRole('button',{name:'저장'}));expect(fetcher).not.toHaveBeenCalled();fireEvent.compositionEnd(title);await act(async()=>{});
 view.container.setAttribute('inert','');fireEvent.click(screen.getByRole('button',{name:'저장'}));expect(fetcher).not.toHaveBeenCalled();view.container.removeAttribute('inert');fireEvent.click(screen.getByRole('button',{name:'저장'}));fireEvent.click(screen.getByRole('button',{name:'저장 중…'}));expect(fetcher).toHaveBeenCalledTimes(1);await act(async()=>finish(Response.json({...ordinary,version:nextVersion})));
});
it('ignores an old save after actor and owner change and keeps the new raw draft',async()=>{
 let finish!:(r:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>finish=resolve)));const view=render(workspace());await ready();fireEvent.click(screen.getByRole('button',{name:'저장'}));
 const next={...ordinary,id:'wp:11',sourceId:11,title:'다른 글'};view.rerender(workspace(next,'다른 운영자'));await waitFor(()=>expect(screen.getByLabelText('제목')).toHaveProperty('value','다른 글'));fireEvent.change(screen.getByLabelText('제목'),{target:{value:'다른 글 입력'}});await act(async()=>finish(Response.json({...ordinary,title:'옛 응답',version:nextVersion})));expect(screen.getByLabelText('제목')).toHaveProperty('value','다른 글 입력');expect(screen.queryByText('저장했습니다.')).toBeNull();
});
it('blocks an old file-input event when the same owner becomes save-only',async()=>{
 const upload=vi.fn();const view=render(<BlogEditor initialDocument={base} onUpload={upload}/>);await ready();const file=view.container.querySelector('input[type=file]')!;view.rerender(<BlogEditor initialDocument={ordinary} onUpload={upload}/>);await ready();fireEvent.change(file,{target:{files:[new File(['x'],'photo.png',{type:'image/png'})]}});expect(upload).not.toHaveBeenCalled();expect(within(screen.getByRole('toolbar',{name:'서식 도구'})).getByRole('button',{name:'사진'})).toHaveProperty('disabled',true);
});
it.each(['private','future','trash'] as const)('does not make unsupported ordinary %s editable',async status=>{
 render(<BlogEditor initialDocument={{...ordinary,status}} onSave={vi.fn()}/>);await waitFor(()=>expect(screen.getByText('현재 원문')).toBeTruthy());expect(screen.queryByRole('button',{name:'저장'})).toBeNull();
});
it('preserves draft and upload affordances when editingScope is absent',async()=>{
 render(<BlogEditor initialDocument={base} onUpload={vi.fn()} onSave={vi.fn()} allowPublish/>);await ready();expect(screen.getByRole('button',{name:'임시 저장'})).toBeTruthy();expect(screen.getByRole('button',{name:'게시'})).toBeTruthy();expect(within(screen.getByRole('toolbar',{name:'서식 도구'})).getByRole('button',{name:'사진'})).toHaveProperty('disabled',false);
});

function photo():CmsMediaLibraryItem{const identity={resource:ordinary.resource,id:ordinary.id,attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'c'.repeat(64)};return {id:3,alt:'기존 대체 텍스트',caption:'기존 설명',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};}
it('keeps current photo caption and ALT editing but refuses new photo/gallery/featured requests',async()=>{
 const asset=photo(),attrs=cmsPhotoAttrsFromAsset(asset,ordinary),serialized=new Editor({extensions:buildExtensions(),content:{type:'doc',content:[{type:'cmsPhoto',attrs},{type:'paragraph'}]}});const html=serialized.getHTML();serialized.destroy();
 const consumed=vi.fn(),fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<BlogEditor initialDocument={{...ordinary,html,featuredPhoto:asset}} onPhotoInserted={consumed} onGalleryInserted={consumed} onFeaturedSelected={consumed} photoToInsert={{asset,token:'new'}} galleryToInsert={{assets:[asset,{...asset,id:4,image:{...asset.image,attachment:4},thumbnail:{...asset.thumbnail,attachment:4}}],token:'gallery'}} featuredToSelect={{asset:null,token:'featured'}}/>);await ready();
 expect(holder.editor!.state.doc.childCount).toBe(2);act(()=>{holder.editor!.commands.setNodeSelection(0);});const before=holder.editor!.state.doc.nodeAt(0)!.attrs;
 fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'새 설명'}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));expect(holder.editor!.state.doc.nodeAt(0)!.attrs).toEqual({...before,caption:'새 설명'});
 fireEvent.change(screen.getByLabelText('사진 대체 텍스트'),{target:{value:'새 대체 텍스트'}});fireEvent.click(screen.getByRole('button',{name:'대체 텍스트 적용'}));expect(holder.editor!.state.doc.nodeAt(0)!.attrs).toEqual({...before,caption:'새 설명',alt:'새 대체 텍스트'});expect(screen.getByRole('button',{name:'대표 사진 해제'})).toHaveProperty('disabled',true);expect(consumed).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});
it.each(['view','edit','compatibility'] as const)('does not infer edit authority from save-only when %s is denied',async denied=>{
 const doc={...ordinary,...(denied==='compatibility'?{compatibility:{editable:false,warnings:[]}}:{operations:{...operations,[denied]:false}})};render(<BlogEditor initialDocument={doc} onSave={vi.fn()}/>);await waitFor(()=>expect(document.querySelector('.blog-editor--readonly')).toBeTruthy());expect(screen.queryByRole('button',{name:'저장'})).toBeNull();
});
it('keeps the exact UUID and payload when retrying a failed save-only operation',async()=>{
 const requests:string[]=[];vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{requests.push(init!.body as string);return Response.json({error:{code:'SOURCE_UNAVAILABLE',message:'private upstream detail'}},{status:503});}));render(workspace());await ready();fireEvent.change(screen.getByLabelText('제목'),{target:{value:'보존할 제목'}});fireEvent.click(screen.getByRole('button',{name:'저장'}));await screen.findByText(/처리하지 못했습니다/);fireEvent.click(screen.getByRole('button',{name:'저장'}));await waitFor(()=>expect(requests).toHaveLength(2));expect(requests[1]).toBe(requests[0]);expect(screen.queryByText('private upstream detail')).toBeNull();expect(screen.getByLabelText('제목')).toHaveProperty('value','보존할 제목');
});
it('ignores the old wider-scope save when the same owner becomes save-only',async()=>{
 let finish!:(r:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>finish=resolve)));const view=render(workspace(base));await ready();fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));
 view.rerender(workspace(ordinary));await screen.findByRole('button',{name:'저장'});fireEvent.change(screen.getByLabelText('제목'),{target:{value:'제한된 현재 입력'}});await act(async()=>finish(Response.json({...base,title:'이전 넓은 응답',version:nextVersion})));expect(screen.getByLabelText('제목')).toHaveProperty('value','제한된 현재 입력');expect(screen.queryByLabelText('사진 파일 선택')).toBeNull();expect(screen.queryByRole('button',{name:'임시 저장'})).toBeNull();
});
it('reads an authorized revision preview without enabling restore',async()=>{
 const history={contentId:ordinary.id,version:ordinary.version,canRestore:true,items:[{id:99,parentId:10,title:'과거 원문',modifiedAt:null,revisionVersion:nextVersion,status:'draft',restorable:true}]};
 const detail={contentId:ordinary.id,resource:ordinary.resource,version:ordinary.version,revisionId:99,revisionVersion:nextVersion,title:'과거 원문',modifiedAt:null,status:'draft',html:'<p>과거 본문</p>',featuredMediaId:0,photoCount:0,restorable:true};
 const fetcher=vi.fn(async(path:string,init?:RequestInit)=>{expect(init?.method??'GET').toBe('GET');return Response.json(path.includes('/revisions?')?history:detail);});vi.stubGlobal('fetch',fetcher);render(workspace());await ready();fireEvent.click(screen.getByRole('button',{name:'수정 이력'}));await screen.findByRole('button',{name:'과거 원문 이력 보기'});fireEvent.click(screen.getByRole('button',{name:'과거 원문 이력 보기'}));await screen.findByText('과거 본문');expect(screen.queryByRole('button',{name:'이 이력으로 복원'})).toBeNull();expect(screen.getByLabelText('제목')).toHaveProperty('value',ordinary.title);expect(fetcher).toHaveBeenCalledTimes(2);
});

it('keeps manual URL-card editing and offers read-only metadata without thumbnails',async()=>{
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(workspace());await ready();fireEvent.click(screen.getByRole('button',{name:'링크 카드'}));expect(screen.getByRole('button',{name:'카드 넣기'})).toBeTruthy();expect(screen.getByRole('button',{name:'링크 정보 가져오기'})).toBeTruthy();expect(screen.queryByRole('button',{name:'썸네일 가져오기'})).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
it.each([true,false])('keeps a save-only conflict rebase bounded when latest scope is present=%s',async present=>{
 const requests:Array<Record<string,unknown>>=[];const latest={...ordinary,title:'서버 최신 제목',version:nextVersion,...(!present?{editingScope:undefined}:{})};
 vi.spyOn(window,'confirm').mockReturnValue(true);vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{if(path==='/api/cms/save'){const body=JSON.parse(init!.body as string);requests.push(body);return requests.length===1?Response.json({error:{code:'CONFLICT'}},{status:409}):Response.json({...ordinary,title:body.title,html:body.html,version:'sha256:'+'c'.repeat(64)});}return Response.json(latest);}));
 render(workspace());await ready();fireEvent.change(screen.getByLabelText('제목'),{target:{value:'내 원문 입력'}});fireEvent.click(screen.getByRole('button',{name:'저장'}));await screen.findByText(/다른 곳에서 수정된 글입니다/);fireEvent.click(screen.getByRole('button',{name:'최신 글과 비교'}));
 if(present){await screen.findByRole('region',{name:'최신 글과 내 입력 비교'});expect(requests).toHaveLength(1);fireEvent.click(screen.getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(screen.getByLabelText('제목')).toHaveProperty('value','내 원문 입력');fireEvent.click(screen.getByRole('button',{name:'저장'}));await screen.findByText('저장했습니다.');expect(requests[1]).toMatchObject({version:nextVersion,intent:'save',title:'내 원문 입력'});expect(requests[1]!.mutationId).not.toBe(requests[0]!.mutationId);expect(requests[1]).not.toHaveProperty('featuredMedia');}
 else{await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'내 입력을 유지하여 다시 편집'})).toBeNull();expect(requests).toHaveLength(1);expect(screen.getByLabelText('제목')).toHaveProperty('value','내 원문 입력');}
 expect(screen.queryByLabelText('사진 파일 선택')).toBeNull();expect(screen.queryByRole('button',{name:'임시 저장'})).toBeNull();
});
