'use client';
import {EntryLogout} from './EntryLogout';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useEditor,EditorContent} from '@tiptap/react';
import {CmsLinkCard} from '@/lib/editor/cms-link-card';
import {OwnedCmsGallery} from '@/lib/owned-cms-gallery';
import {publicRichLinkHref} from '@/lib/public-rich-link';
import {EditorToolbarIcon} from './EditorToolbarIcon';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import {Table,TableCell,TableHeader,TableRow} from '@tiptap/extension-table';
import {PublicRichBody} from './PublicRichBody';
import {OwnedCmsPhoto,ownedCmsMediaUrl,ownedCmsPhotoAttrs,ownedCmsUploadResult,type OwnedCmsMediaUploadResult} from '@/lib/owned-cms-photo';
import './owned-draft-editor.css';

const RESOURCES=[['stories.rescue','구조 소식'],['stories.animal_updates','구조 동물 소식'],['stories.press','언론 보도'],['stories.notice','공지사항'],['stories.report','활동 보고']] as const;
type Resource=typeof RESOURCES[number][0];
type Saved={id:string;version:number};
type Stored={id:string;resource:Resource;version:number;title:string;body:string;createdAt:string;updatedAt:string};
type Preview={title:string;document:unknown;omittedMedia:number;omittedLinks:number};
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
 const editor=useEditor({immediatelyRender:false,extensions:[StarterKit.configure({heading:{levels:[2,3]},link:{openOnClick:false,autolink:false,HTMLAttributes:{target:null,rel:null,class:null}}}),CmsLinkCard,OwnedCmsGallery,TextAlign.configure({types:['heading','paragraph']}),Table.configure({resizable:false}),TableRow,TableHeader,TableCell,OwnedCmsPhoto],content:'<p></p>',onUpdate:()=>setDirty(true)});
 const [summary,setSummary]=useState(''),[publishAt,setPublishAt]=useState(''),[publishStatus,setPublishStatus]=useState('draft'),[confirmedPhotos,setConfirmedPhotos]=useState<string[]>([]),[evidence,setEvidence]=useState(''),[rightsChecked,setRightsChecked]=useState(false),[desiredStatus,setDesiredStatus]=useState('draft');
 const fileRef=useRef<HTMLInputElement>(null);
 const [title,setTitle]=useState(''),[resource,setResource]=useState<Resource>(initialResource),[current,setCurrent]=useState<Saved|null>(null),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(draftId!==null),[uploading,setUploading]=useState(false),[message,setMessage]=useState(''),[preview,setPreview]=useState<Preview|null>(null),[mediaLibrary,setMediaLibrary]=useState<OwnedCmsMediaUploadResult[]>([]);
 const errorMessage=useCallback((status:number,kind:'save'|'load'|'upload'|'preview'='save')=>{
  if(status===401)return '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.';
  if(status===409)return '다른 저장 내용이 확인됐습니다. 새로고침 후 다시 확인해 주세요.';
  if(kind==='upload')return status===503?'사진 저장소를 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.':'사진을 업로드하지 못했습니다. 파일을 확인하고 다시 시도해 주세요.';
  if(kind==='load')return '초안을 불러오지 못했습니다. 작성자와 분류를 확인해 주세요.';
  if(kind==='preview')return '미리보기를 불러오지 못했습니다. 저장된 초안을 다시 확인해 주세요.';
  return '저장하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.';
 },[]);
 useEffect(()=>{if(!draftId||!editor)return;let active=true;setLoading(true);setMessage('');
  void (async()=>{try{const response=await fetch(`/api/cms/owned-drafts/${draftId}?resource=${resource}`,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!response.ok)throw Object.assign(new Error(),{status:response.status});const item=stored(await response.json(),draftId,resource);if(!item)throw new Error();if(!active)return;setTitle(item.title);setResource(item.resource);setCurrent({id:item.id,version:item.version});editor.commands.setContent(item.body,{emitUpdate:false});setDirty(false);
   const metadataResponse=await fetch(`/api/cms/owned-drafts/${draftId}/metadata`,{cache:'no-store'});if(metadataResponse.ok){const meta=await metadataResponse.json();if(active){setSummary(meta.summary);setPublishAt(meta.publishAt?new Date(Date.parse(meta.publishAt)+9*3600000).toISOString().slice(0,16):'');setConfirmedPhotos(meta.rights);setPublishStatus(meta.status);}}
   try{const libraryResponse=await fetch(`/api/cms/owned-drafts/${draftId}/media`,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(libraryResponse.ok){const library=libraryResults(await libraryResponse.json(),draftId);if(active)setMediaLibrary(library);}}
   catch{/* The saved draft remains usable when its optional media list is unavailable. */}}
   catch(error){if(!active)return;setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status),'load'):'초안을 불러오지 못했습니다. 작성자와 분류를 확인해 주세요.');}
   finally{if(active)setLoading(false);}})();return()=>{active=false;};
 },[draftId,editor,errorMessage,resource]);
 async function save(){if(!editor||busy)return;setBusy(true);setMessage('');try{
   const mutationId=crypto.randomUUID(),command={mutationId,resource,title,body:editor.getHTML()},creating=current===null;
   const response=await fetch(creating?'/api/cms/owned-drafts':`/api/cms/owned-drafts/${current.id}`,{method:creating?'POST':'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(creating?command:{...command,version:current.version})});
   if(!response.ok)throw Object.assign(new Error(),{status:response.status});const next=saved(await response.json());if(!next)throw new Error();setCurrent(next);
   const metaResponse=await fetch(`/api/cms/owned-drafts/${next.id}/metadata`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:next.version,summary,publishAt:publishAt?new Date(publishAt+'+09:00').toISOString().replace('.000Z','Z'):null})});
   if(!metaResponse.ok)throw Object.assign(new Error(),{status:metaResponse.status});
   setDirty(false);setMessage('초안을 저장했습니다.');
   if(desiredStatus==='published'){const pub=await fetch(`/api/cms/owned-drafts/${next.id}/publish`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource,version:next.version})});if(!pub.ok){setMessage(pub.status===409?'게시 전 본문 사진의 권리를 확인해 주세요.':'게시하지 못했습니다.');}else{setPublishStatus('published');setMessage(publishAt&&Date.parse(publishAt+'+09:00')>Date.now()?'예약 게시했습니다.':'게시했습니다.');}}

   if(creating&&typeof window!=='undefined'){const url='/admin/owned-drafts/'+next.id+'?'+new URLSearchParams({resource});window.history.replaceState(window.history.state,'',url);}
  }catch(error){setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status),'save'):'저장하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.');}finally{setBusy(false);}}
 async function showPreview(){if(!current||dirty||busy)return;setBusy(true);setMessage('');try{
   const response=await fetch(`/api/cms/owned-drafts/${current.id}/preview`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource,version:current.version})});if(!response.ok)throw Object.assign(new Error(),{status:response.status});const data=await response.json() as Record<string,unknown>,body=data.body as Record<string,unknown>;
   if(typeof data.title!=='string'||!body||typeof body!=='object'||!Number.isSafeInteger(body.omittedMedia)||!Number.isSafeInteger(body.omittedLinks))throw new Error();setPreview({title:data.title,document:body.document,omittedMedia:body.omittedMedia as number,omittedLinks:body.omittedLinks as number});
  }catch(error){setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status),'preview'):'미리보기를 불러오지 못했습니다. 저장된 초안을 다시 확인해 주세요.');}finally{setBusy(false);}}
 async function uploadPhoto(file:File){
  if(readOnly)return;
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
  }catch(error){setMessage(error&&typeof error==='object'&&'status'in error?errorMessage(Number((error as {status:unknown}).status),'upload'):'사진을 업로드하지 못했습니다. 파일을 확인하고 다시 시도해 주세요.');}
  finally{setUploading(false);}
 }
 function insertSavedPhoto(item:OwnedCmsMediaUploadResult){const attrs=ownedCmsPhotoAttrs(item);if(!attrs||!editor?.chain().focus().insertContent({type:'ownedCmsPhoto',attrs}).run())return;setMessage('저장된 사진을 본문에 넣었습니다. 초안을 저장해 주세요.');}
 async function confirmPhoto(assetId:string){if(!current||dirty||!rightsChecked||!evidence.trim())return;setBusy(true);try{const response=await fetch(`/api/cms/owned-drafts/${current.id}/rights`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:current.version,assetId,confirmed:true,evidence})});if(!response.ok)throw new Error();setConfirmedPhotos(items=>[...new Set([...items,assetId])]);setMessage('사진의 공개 사용 권리를 확인했습니다.');}catch{setMessage('권리를 확인하지 못했습니다. 저장 상태와 권한을 확인해 주세요.');}finally{setBusy(false);}}
 function insertLink(card=false){if(!editor)return;const url=window.prompt('링크 주소 (https://)');if(!url)return;const href=publicRichLinkHref(url);if(!href){setMessage('올바른 공개 웹 주소를 입력해 주세요.');return;}if(card){const cardTitle=window.prompt('링크 카드 제목')??'';if(cardTitle.trim())editor.chain().focus().insertContent({type:'cmsLinkCard',attrs:{url:href,title:cardTitle}}).run();}else editor.chain().focus().extendMarkRange('link').setLink({href}).run();}
 function insertGallery(){const photos=mediaLibrary.slice(0,20).flatMap(item=>{const attrs=ownedCmsPhotoAttrs(item);return attrs?[attrs]:[];});if(photos.length<2){setMessage('사진을 두 장 이상 올린 뒤 갤러리를 넣어 주세요.');return;}editor?.chain().focus().insertContent({type:'ownedCmsGallery',content:photos.map(attrs=>({type:'ownedCmsPhoto',attrs}))}).run();}
 const readOnly=publishStatus!=='draft';
 // Restoring editor availability is not a content edit. Tiptap otherwise emits
 // an update and marks the freshly loaded draft as needing another save.
 useEffect(()=>{editor?.setEditable(!loading&&!readOnly,false);},[editor,loading,readOnly]);
 const command=(run:()=>void)=>()=>run();
 return <main id="main" className="owned-editor">
  <header className="owned-editor__header"><a href="/admin/owned-drafts">위액트 CMS</a><EntryLogout blocked={busy||loading||uploading} onBeforeLogout={()=>!dirty||window.confirm('저장하지 않은 입력이 있습니다. 로그아웃할까요?')}/></header>
  <div className="owned-editor__intro"><p>WEACT · 활동 소식</p><h1>{draftId?'활동 소식 수정':'활동 소식 작성'}</h1><p>제목·본문·게시 정보를 입력하고 사진의 공개 권리를 확인해 주세요.</p></div>
  <label className="owned-editor__field">게시판 분류<select value={resource} disabled={!!current} onChange={event=>setResource(event.target.value as Resource)}>{RESOURCES.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
  <label className="owned-editor__field">제목<input value={title} disabled={readOnly} maxLength={300} onChange={event=>{setTitle(event.target.value);setDirty(true);}} placeholder="제목을 입력하세요"/></label>
  <label className="owned-editor__field">요약<textarea maxLength={300} value={summary} disabled={readOnly} onChange={e=>{setSummary(e.target.value);setDirty(true);}} placeholder="목록에 표시할 요약 (비워두면 본문에서 생성)"/></label>
  <label className="owned-editor__field">게시일 (한국시간)<input type="datetime-local" value={publishAt} disabled={readOnly} onChange={e=>{setPublishAt(e.target.value);setDirty(true);}}/></label>
  <label className="owned-editor__field">게시 상태<select value={readOnly?publishStatus:desiredStatus} disabled={readOnly} onChange={e=>setDesiredStatus(e.target.value)}><option value="draft">임시저장</option><option value="published">공개 중 (미래 게시일은 예약)</option>{publishStatus==='revoked'&&<option value="revoked">공개 철회</option>}</select></label>
  <fieldset disabled={loading||busy||uploading||readOnly} style={{border:0,padding:0,margin:0}}>
  <div className="owned-editor__toolbar" role="toolbar" aria-label="본문 편집 도구" onMouseDown={event=>event.preventDefault()}>
   <button type="button" disabled={!editor} aria-label="굵게" aria-pressed={editor?.isActive('bold')??false} onClick={command(()=>editor?.chain().focus().toggleBold().run())}><strong>B</strong></button>
   <button type="button" disabled={!editor} aria-label="기울임" aria-pressed={editor?.isActive('italic')??false} onClick={command(()=>editor?.chain().focus().toggleItalic().run())}><em>I</em></button>
   <button type="button" aria-label="밑줄" aria-pressed={editor?.isActive('underline')??false} onClick={()=>editor?.chain().focus().toggleUnderline().run()}><EditorToolbarIcon name="underline"/></button>
   <button type="button" aria-label="취소선" aria-pressed={editor?.isActive('strike')??false} onClick={()=>editor?.chain().focus().toggleStrike().run()}><EditorToolbarIcon name="strike"/></button>
   {(['left','center','right'] as const).map((align,i)=><button type="button" key={align} aria-label={['왼쪽 정렬','가운데 정렬','오른쪽 정렬'][i]} onClick={()=>editor?.chain().focus().setTextAlign(align).run()}><EditorToolbarIcon name={align}/></button>)}
   <button type="button" aria-label="링크" onClick={()=>insertLink()}><EditorToolbarIcon name="link"/></button><button type="button" aria-label="링크 카드" onClick={()=>insertLink(true)}><EditorToolbarIcon name="card"/></button><button type="button" aria-label="갤러리" onClick={insertGallery}><EditorToolbarIcon name="gallery"/></button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().setParagraph().run())}>본문</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().toggleHeading({level:2}).run())}>큰 제목</button><button type="button" onClick={()=>editor?.chain().focus().toggleHeading({level:3}).run()}>중간 제목</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().toggleBulletList().run())}>글머리 목록</button><button type="button" onClick={()=>editor?.chain().focus().toggleOrderedList().run()}>번호 목록</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().toggleBlockquote().run())}>인용</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run())}>표 넣기</button>
   <button type="button" disabled={!editor||loading||busy||uploading} onClick={()=>{if(!current){setMessage('먼저 초안을 저장한 뒤 사진을 올려 주세요.');return;}fileRef.current?.click();}}>사진</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().undo().run())}>실행 취소</button>
   <button type="button" disabled={!editor} onClick={command(()=>editor?.chain().focus().redo().run())}>다시 실행</button>
  </div>
  </fieldset>
  {current&&mediaLibrary.length>0&&<section className="owned-editor__library" aria-label="이 초안의 저장된 사진"><h2>저장된 사진</h2><label>권리 근거<input value={evidence} maxLength={2000} onChange={e=>setEvidence(e.target.value)} placeholder="직접 촬영 또는 이용 허락 내용"/></label><label><input type="checkbox" checked={rightsChecked} onChange={e=>setRightsChecked(e.target.checked)}/> 공개 사용 권리를 보유하고 있음을 확인합니다.</label>{dirty&&<p>먼저 초안을 저장한 뒤 사진별 권리를 확인해 주세요.</p>}<ul>{mediaLibrary.map(item=><li key={item.assetId}><button type="button" disabled={loading||busy||uploading||readOnly} onClick={()=>insertSavedPhoto(item)}><img src={ownedCmsMediaUrl(item.assetId,'card_320',item.variants.card_320.sha256)} alt="" width="120" height="120"/><span>본문에 넣기</span></button>{confirmedPhotos.includes(item.assetId)?<span>권리 확인 완료</span>:<button type="button" disabled={busy||dirty||!rightsChecked||!evidence.trim()||readOnly} onClick={()=>confirmPhoto(item.assetId)}>공개 권리 확인</button>}</li>)}</ul></section>}
  <div className="owned-editor__body"><EditorContent editor={editor}/></div>
  <input ref={fileRef} className="owned-editor__file" type="file" accept="image/jpeg,image/png,image/webp" aria-label="본문 사진" disabled={loading||busy||uploading||readOnly} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void uploadPhoto(file);}}/>
  <p className="owned-editor__media-note">사진을 올리고 초안을 저장한 뒤, 이용 허락 근거를 입력하고 각 사진의 공개 권리를 확인해 주세요.</p>
  <div className="owned-editor__actions"><p role="status" aria-live="polite">{loading?'초안을 불러오는 중…':message}</p><button type="button" className="button button-primary" disabled={loading||busy||readOnly||!title.trim()||!editor} onClick={save}>{busy?'처리 중…':'초안 저장'}</button><button type="button" className="button" disabled={loading||busy||!current||dirty} onClick={showPreview}>저장된 초안 미리보기</button></div>
  {preview&&<div className="owned-editor__overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setPreview(null);}}><section className="owned-editor__preview" role="dialog" aria-modal="true" aria-labelledby="owned-preview-title"><header><h2 id="owned-preview-title">저장된 초안 미리보기</h2><button type="button" onClick={()=>setPreview(null)}>닫기</button></header><article><h1>{preview.title}</h1><PublicRichBody document={preview.document}/></article></section></div>}
 </main>;
}
