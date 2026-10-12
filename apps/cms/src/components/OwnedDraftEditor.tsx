'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useEditor,EditorContent} from '@tiptap/react';
import {NodeSelection} from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import {Table,TableCell,TableHeader,TableRow} from '@tiptap/extension-table';
import {PublicRichBody} from './PublicRichBody';
import {OwnedCmsPhoto,ownedCmsMediaUrl,ownedCmsPhotoAttrs,ownedCmsUploadResult,isOwnedCmsPhotoAttrs,type OwnedCmsMediaUploadResult,type OwnedCmsPhotoAttrs} from '@/lib/owned-cms-photo';
import './owned-draft-editor.css';

const RESOURCES=[['stories.rescue','구조 소식'],['stories.animal_updates','구조 동물 소식'],['stories.press','언론 보도'],['stories.notice','공지사항'],['stories.report','활동 보고']] as const;
type Resource=typeof RESOURCES[number][0];
type Saved={id:string;version:number};
type Stored={id:string;resource:Resource;version:number;title:string;body:string;createdAt:string;updatedAt:string};
type Preview={title:string;document:unknown;omittedMedia:number;omittedLinks:number};
type PhotoTarget={position:number;node:import('@tiptap/pm/model').Node;attrs:OwnedCmsPhotoAttrs};
function libraryResults(value:unknown,draftId:string):OwnedCmsMediaUploadResult[]{
 if(!value||typeof value!=='object'||Array.isArray(value))return[];const row=value as Record<string,unknown>;
 if(row.draftId!==draftId||!Array.isArray(row.items)||typeof row.hasMore!=='boolean'||row.items.length>50)return[];
 const results:OwnedCmsMediaUploadResult[]=[];for(const item of row.items){if(!item||typeof item!=='object'||Array.isArray(item))return[];const media=item as Record<string,unknown>;
  const checked=ownedCmsUploadResult({assetId:media.assetId,assetVersion:media.assetVersion,processingStatus:'ready',rightsStatus:media.rightsStatus,replayed:false,variants:media.variants});if(!checked||typeof media.createdAt!=='string'||!Number.isFinite(Date.parse(media.createdAt)))return[];results.push(checked);}
 if(new Set(results.map(item=>item.assetId)).size!==results.length)return[];return results;
}
function saved(value:unknown):Saved|null{if(!value||typeof value!=='object')return null;const row=(value as {draft?:unknown}).draft;if(!row||typeof row!=='object')return null;const draft=row as Record<string,unknown>;return typeof draft.id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(draft.id)&&Number.isSafeInteger(draft.version)&&(draft.version as number)>0?{id:draft.id,version:draft.version as number}:null;}
function stored(value:unknown,id:string,resource:Resource):Stored|null{if(!value||typeof value!=='object'||Array.isArray(value))return null;const row=(value as {draft?:unknown}).draft;if(!row||typeof row!=='object'||Array.isArray(row))return null;const item=row as Record<string,unknown>;return item.id===id&&item.resource===resource&&Number.isSafeInteger(item.version)&&typeof item.title==='string'&&typeof item.body==='string'&&typeof item.createdAt==='string'&&typeof item.updatedAt==='string'?item as unknown as Stored:null;}

export function OwnedDraftEditor({draftId=null,initialResource='stories.rescue'}:{draftId?:string|null;initialResource?:Resource}){
 const editor=useEditor({immediatelyRender:false,extensions:[StarterKit,TextAlign.configure({types:['heading','paragraph']}),Table.configure({resizable:false}),TableRow,TableHeader,TableCell,OwnedCmsPhoto],content:'<p></p>',onUpdate:()=>setDirty(true)});
 const fileRef=useRef<HTMLInputElement>(null);
 const photoTargetRef=useRef<PhotoTarget|null>(null);
 const [title,setTitle]=useState(''),[resource,setResource]=useState<Resource>(initialResource),[current,setCurrent]=useState<Saved|null>(null),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(draftId!==null),[uploading,setUploading]=useState(false),[composing,setComposing]=useState(false),[message,setMessage]=useState(''),[preview,setPreview]=useState<Preview|null>(null),[mediaLibrary,setMediaLibrary]=useState<OwnedCmsMediaUploadResult[]>([]),[photoTarget,setPhotoTarget]=useState<PhotoTarget|null>(null),[photoAlt,setPhotoAlt]=useState(''),[photoCaption,setPhotoCaption]=useState('');
 const errorMessage=useCallback((status:number)=>status===401?'로그인 세션이 만료되었습니다. 다시 로그인해 주세요.':status===409?'다른 저장 내용이 확인됐습니다. 새로고침 후 다시 확인해 주세요.':'저장하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.',[]);
 useEffect(()=>{if(!editor)return;const sync=()=>{const selection=editor.state.selection;if(selection instanceof NodeSelection&&selection.node.type.name==='ownedCmsPhoto'&&selection.$from.depth===0){const next={position:selection.from,node:selection.node,attrs:selection.node.attrs as OwnedCmsPhotoAttrs},previous=photoTargetRef.current;if(previous?.position!==next.position||previous.node!==next.node){photoTargetRef.current=next;setPhotoTarget(next);setPhotoAlt(next.attrs.alt);setPhotoCaption(next.attrs.caption);}}else if(!document.activeElement?.closest('.owned-editor__photo-controls')){photoTargetRef.current=null;setPhotoTarget(null);}};editor.on('selectionUpdate',sync);editor.on('transaction',sync);sync();return()=>{editor.off('selectionUpdate',sync);editor.off('transaction',sync);};},[editor]);
 useEffect(()=>{if(!draftId||!editor)return;let active=true;setLoading(true);setMessage('');
  void (async()=>{try{const response=await fetch(`/api/cms/owned-drafts/${draftId}?resource=${resource}`,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!response.ok)throw Object.assign(new Error(),{status:response.status});const item=stored(await response.json(),draftId,resource);if(!item)throw new Error();if(!active)return;setTitle(item.title);setResource(item.resource);setCurrent({id:item.id,version:item.version});editor.commands.setContent(item.body,{emitUpdate:false});setDirty(false);
   try{const libraryResponse=await fetch(`/api/cms/owned-drafts/${draftId}/media`,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(libraryResponse.ok){const library=libraryResults(await libraryResponse.json(),draftId);if(active)setMediaLibrary(library);}}
   catch{/* The saved draft remains usable when its optional media list is unavailable. */}}
   catch(error){if(!active)return;setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status)):'초안을 불러오지 못했습니다. 작성자와 분류를 확인해 주세요.');}
   finally{if(active)setLoading(false);}})();return()=>{active=false;};
 },[draftId,editor,errorMessage,resource]);
 async function save(){if(!editor||busy)return;setBusy(true);setMessage('');try{
   const mutationId=crypto.randomUUID(),command={mutationId,resource,title,body:editor.getHTML()},creating=current===null;
   const response=await fetch(creating?'/api/cms/owned-drafts':`/api/cms/owned-drafts/${current.id}`,{method:creating?'POST':'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(creating?command:{...command,version:current.version})});
   if(!response.ok)throw Object.assign(new Error(),{status:response.status});const next=saved(await response.json());if(!next)throw new Error();setCurrent(next);setDirty(false);setMessage('초안을 저장했습니다.');
  }catch(error){setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status)):'저장하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.');}finally{setBusy(false);}}
 async function showPreview(){if(!current||dirty||busy)return;setBusy(true);setMessage('');try{
   const response=await fetch(`/api/cms/owned-drafts/${current.id}/preview`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource,version:current.version})});if(!response.ok)throw Object.assign(new Error(),{status:response.status});const data=await response.json() as Record<string,unknown>,body=data.body as Record<string,unknown>;
   if(typeof data.title!=='string'||!body||typeof body!=='object'||!Number.isSafeInteger(body.omittedMedia)||!Number.isSafeInteger(body.omittedLinks))throw new Error();setPreview({title:data.title,document:body.document,omittedMedia:body.omittedMedia as number,omittedLinks:body.omittedLinks as number});
  }catch(error){setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status)):'미리보기를 불러오지 못했습니다. 저장된 초안을 다시 확인해 주세요.');}finally{setBusy(false);}}
 async function uploadPhoto(file:File){
  if(!current){setMessage('먼저 초안을 저장한 뒤 사진을 올려 주세요.');return;}
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<12||file.size>20*1024*1024){setMessage('JPG, PNG, WebP 사진(20MB 이하)만 올릴 수 있습니다.');return;}
  setUploading(true);setMessage('사진을 업로드하는 중…');
  try{
   const response=await fetch(`/api/cms/owned-drafts/${current.id}/media`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type,'X-CMS-Mutation-Id':crypto.randomUUID()},body:file});
   if(!response.ok)throw Object.assign(new Error(),{status:response.status});
   const uploaded=await response.json(),attrs=ownedCmsPhotoAttrs(uploaded),result=ownedCmsUploadResult(uploaded);if(!attrs||!result)throw new Error();
   setMediaLibrary(items=>[result,...items.filter(item=>item.assetId!==result.assetId)].slice(0,50));
   if(!editor?.chain().focus().insertContent({type:'ownedCmsPhoto',attrs}).run())throw new Error();
   setMessage('사진을 본문에 넣었습니다. 초안을 저장해 주세요.');
  }catch(error){setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status)):'사진을 업로드하지 못했습니다. 파일을 확인하고 다시 시도해 주세요.');}
  finally{setUploading(false);}
 }
 function insertSavedPhoto(item:OwnedCmsMediaUploadResult){const attrs=ownedCmsPhotoAttrs(item);if(!attrs||!editor?.chain().focus().insertContent({type:'ownedCmsPhoto',attrs}).run())return;setMessage('저장된 사진을 본문에 넣었습니다. 초안을 저장해 주세요.');}
 function cancelPhotoDescription(){if(!photoTarget)return;setPhotoAlt(photoTarget.attrs.alt);setPhotoCaption(photoTarget.attrs.caption);}
 function applyPhotoDescription(){
  if(!editor||!photoTarget||busy||uploading||composing)return;
  const currentNode=editor.state.doc.nodeAt(photoTarget.position);
  if(currentNode!==photoTarget.node||currentNode.type.name!=='ownedCmsPhoto'){setMessage('선택한 사진이 바뀌었습니다. 사진을 다시 선택해 주세요.');return;}
  const attrs={...photoTarget.attrs,alt:photoAlt,caption:photoCaption};if(!isOwnedCmsPhotoAttrs(attrs)){setMessage('사진 대체 텍스트 또는 설명 길이를 확인해 주세요.');return;}
  editor.view.dispatch(editor.state.tr.setNodeMarkup(photoTarget.position,undefined,attrs));const next={position:photoTarget.position,node:editor.state.doc.nodeAt(photoTarget.position)!,attrs};photoTargetRef.current=next;setPhotoTarget(next);setMessage('사진 설명을 적용했습니다. 초안을 저장해 주세요.');
 }
 const command=(run:()=>void)=>()=>run();
 return <main id="main" className="owned-editor">
  <header className="owned-editor__header"><a href="/admin/owned-drafts">위액트 CMS</a><a href="/api/cms/logout" onClick={async event=>{event.preventDefault();try{await fetch('/api/cms/logout',{method:'POST',credentials:'same-origin'});}finally{location.assign('/admin/login');}}}>로그아웃</a></header>
  <div className="owned-editor__intro"><p>Next CMS · 저장된 초안</p><h1>{draftId?'활동 소식 수정':'활동 소식 작성'}</h1><p>이 문서는 새 Next CMS의 독립 초안으로 저장됩니다.</p></div>
  <label className="owned-editor__field">게시판 분류<select value={resource} disabled={!!current} onChange={event=>setResource(event.target.value as Resource)}>{RESOURCES.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
  <label className="owned-editor__field">제목<input value={title} maxLength={300} onChange={event=>{setTitle(event.target.value);setDirty(true);}} placeholder="제목을 입력하세요"/></label>
  <div className="owned-editor__toolbar" role="toolbar" aria-label="본문 편집 도구" onMouseDown={event=>event.preventDefault()}>
   <button type="button" disabled={!editor} aria-label="굵게" aria-pressed={editor?.isActive('bold')??false} onClick={command(()=>editor?.chain().focus().toggleBold().run())}><strong>B</strong></button>
   <button type="button" disabled={!editor} aria-label="기울임" aria-pressed={editor?.isActive('italic')??false} onClick={command(()=>editor?.chain().focus().toggleItalic().run())}><em>I</em></button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().setParagraph().run())}>본문</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().toggleHeading({level:2}).run())}>제목</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().toggleBulletList().run())}>목록</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().toggleBlockquote().run())}>인용</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run())}>표 넣기</button>
   <button type="button" disabled={!editor||loading||busy||uploading} onClick={()=>{if(!current){setMessage('먼저 초안을 저장한 뒤 사진을 올려 주세요.');return;}fileRef.current?.click();}}>사진</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().undo().run())}>실행 취소</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().redo().run())}>다시 실행</button>
  </div>
  {current&&mediaLibrary.length>0&&<section className="owned-editor__library" aria-label="이 초안의 저장된 사진"><h2>저장된 사진</h2><ul>{mediaLibrary.map(item=><li key={item.assetId}><button type="button" disabled={loading||busy||uploading} onClick={()=>insertSavedPhoto(item)}><img src={ownedCmsMediaUrl(item.assetId,'card_320',item.variants.card_320.sha256)} alt="" width="120" height="120"/><span>본문에 넣기</span></button></li>)}</ul></section>}
  {photoTarget&&<aside className="owned-editor__photo-controls" aria-label="사진 편집" onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}><strong>선택한 사진 설명</strong><label>사진 대체 텍스트<input aria-label="사진 대체 텍스트" value={photoAlt} maxLength={2000} disabled={busy||uploading} onChange={event=>setPhotoAlt(event.target.value)}/></label><label>사진 설명<textarea aria-label="사진 설명" value={photoCaption} maxLength={4000} disabled={busy||uploading} onChange={event=>setPhotoCaption(event.target.value)}/></label><div><button type="button" disabled={busy||uploading||composing} onClick={applyPhotoDescription}>사진 설명 적용</button><button type="button" disabled={busy||uploading||composing} onClick={cancelPhotoDescription}>사진 설명 편집 취소</button></div></aside>}
  <div className="owned-editor__body"><EditorContent editor={editor}/></div>
  <input ref={fileRef} className="owned-editor__file" type="file" accept="image/jpeg,image/png,image/webp" aria-label="본문 사진" disabled={loading||busy||uploading} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void uploadPhoto(file);}}/>
  <p className="owned-editor__media-note">본문 사진은 비공개 MinIO 저장소에 원본과 320·640·960·1600px WebP 파생본으로 저장됩니다. 업로드한 사진을 공개하려면 초안 저장 후 권리 확인이 필요합니다.</p>
  <div className="owned-editor__actions"><p role="status" aria-live="polite">{loading?'초안을 불러오는 중…':message}</p><button type="button" className="button button-primary" disabled={loading||busy||!title.trim()||!editor} onClick={save}>{busy?'처리 중…':'초안 저장'}</button><button type="button" className="button" disabled={loading||busy||!current||dirty} onClick={showPreview}>저장된 초안 미리보기</button></div>
  {preview&&<div className="owned-editor__overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setPreview(null);}}><section className="owned-editor__preview" role="dialog" aria-modal="true" aria-labelledby="owned-preview-title"><header><h2 id="owned-preview-title">저장된 초안 미리보기</h2><button type="button" onClick={()=>setPreview(null)}>닫기</button></header><article><h1>{preview.title}</h1><PublicRichBody document={preview.document}/></article></section></div>}
 </main>;
}
