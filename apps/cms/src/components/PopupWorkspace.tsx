'use client';
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import type {PopupFields,PopupPage,PopupPublication,PopupRecord,PopupSaveInput} from '@/contracts/popups';
import {popupLocalToUtc,popupUtc,popupUtcToLocal} from '@/lib/popup-time';
import {EntryLogout} from './EntryLogout';
import {CmsRemoteDataGrid} from './CmsRemoteDataGrid';
import type {CellContext} from '@tanstack/react-table';
import {PopupExposureOverview} from './PopupExposureOverview';
import './popup-workspace.css';
import {PopupRichEditor} from './PopupRichEditor';
import {PopupRichBody} from './PopupRichBody';

// Keep the action cell component stable so preview dialogs can restore trigger focus.
function PopupGridActions({row,table}:CellContext<PopupRecord,unknown>){
 const item=row.original,actions=table.options.meta as {canEdit:boolean;onEdit:(item:PopupRecord)=>void;onPreview:(item:PopupRecord,trigger:HTMLButtonElement)=>void};
 return <div className="cms-data-grid__actions">{actions.canEdit&&<button type="button" className="button" aria-label={item.title+' 편집'} onClick={()=>actions.onEdit(item)}>편집</button>}<button type="button" className="button" aria-label={item.title+' 미리보기'} onClick={event=>actions.onPreview(item,event.currentTarget)}>미리보기</button></div>;
}
type Draft={title:string;message:string;bodyHtml:string;start:string;end:string;buttonLabel:string;buttonUrl:string};
type Editing={owner:PopupRecord|null;draft:Draft};
type FieldFeedback={field:keyof Draft;message:string;editing:Editing;source:PopupPage;actor:string;epoch:number};
type Comparison={latest:PopupRecord;page:PopupPage;owner:PopupRecord;source:PopupPage;actor:string;epoch:number};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ERROR='팝업을 불러오거나 저장하지 못했습니다. 입력을 유지했습니다. 다시 시도해 주세요.';
const CREATE_RECOVERY='팝업 생성 결과를 확인하지 못했습니다. 같은 요청 다시 시도로 먼저 확인해 주세요. 수정한 입력은 유지하며 아직 저장하지 않습니다.';
const INPUT_ERROR='제목·안내 문구와 노출 기간, 선택 버튼의 입력을 확인해 주세요.';
const FORMAT=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value as Record<string,unknown>;}
function text(value:unknown,max:number,bytes:number,multiline=false):string{if(typeof value!=='string'||!value.isWellFormed()||Array.from(value).length>max||new TextEncoder().encode(value).length>bytes||(multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))throw new Error();return value;}
function destination(value:unknown):string{
 if(typeof value!=='string'||value.length>2000||!value.length||/[^\x21-\x7e]|\\|%(?![a-f0-9]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(value))throw new Error();
 const relative=value.startsWith('/')&&!value.startsWith('//');if(!relative&&!/^https:\/\//i.test(value))throw new Error();
 const parsed=new URL(value,'https://weact-new.devfor.link');if(parsed.protocol!=='https:'||!parsed.hostname||parsed.username||parsed.password||relative&&parsed.origin!=='https://weact-new.devfor.link')throw new Error();return value;
}
class PopupFieldFailure extends Error {constructor(readonly field:keyof Draft,message:string){super(message);}}
function fieldValue<T>(field:keyof Draft,message:string,validate:()=>T):T{try{return validate();}catch{throw new PopupFieldFailure(field,message);}}
function canonical(draft:Draft,publication:PopupPublication):PopupFields{
 const title=fieldValue('title','팝업 제목은 120자 이내로 입력하고 줄바꿈·제어문자를 빼 주세요.',()=>{const value=text(draft.title,10000,40000).replace(/^ +| +$/g,'');return text(value,120,480);});if(!title.length)throw new PopupFieldFailure('title','팝업 제목을 입력해 주세요.');
 const message=fieldValue('message','안내 문구는 4000자 이내로 입력하고 줄바꿈·탭 외 제어문자를 빼 주세요.',()=>text(draft.message.replace(/\r\n?/g,'\n'),4000,16000,true));if(!message.length)throw new PopupFieldFailure('message','안내 문구를 입력해 주세요.');
 const startsAt=fieldValue('start','올바른 노출 시작 일시를 한국시간으로 입력해 주세요.',()=>popupLocalToUtc(draft.start)),endsAt=fieldValue('end','올바른 노출 종료 일시를 한국시간으로 입력해 주세요.',()=>popupLocalToUtc(draft.end));
 if((startsAt===null)!==(endsAt===null)){const missing=startsAt===null?'start':'end';throw new PopupFieldFailure(missing,(missing==='start'?'노출 시작':'노출 종료')+' 일시를 입력해 주세요. 시작과 종료는 함께 입력해야 합니다.');}
 if(publication==='enabled'&&startsAt===null)throw new PopupFieldFailure('start','사용 상태로 저장하려면 노출 시작과 종료 일시를 입력해 주세요.');
 if(startsAt&&endsAt&&endsAt<=startsAt)throw new PopupFieldFailure('end','노출 종료 일시는 시작 일시보다 뒤여야 합니다.');
 if(startsAt&&endsAt&&new Date(endsAt).valueOf()-new Date(startsAt).valueOf()>366*86400000)throw new PopupFieldFailure('end','노출 기간은 366일 이내로 입력해 주세요.');
 const buttonLabel=fieldValue('buttonLabel','버튼 이름은 40자 이내로 입력하고 줄바꿈·제어문자를 빼 주세요.',()=>{const value=text(draft.buttonLabel,10000,40000).replace(/^ +| +$/g,'');return value===''?null:text(value,40,160);});
 const buttonUrl=fieldValue('buttonUrl','사이트 경로(/로 시작) 또는 HTTPS 주소를 2000자 이내로 입력해 주세요. 한글 주소는 인코딩해 주세요.',()=>draft.buttonUrl===''?null:destination(draft.buttonUrl));
 if((buttonLabel===null)!==(buttonUrl===null))throw new PopupFieldFailure(buttonLabel===null?'buttonLabel':'buttonUrl',buttonLabel===null?'버튼 이름과 링크는 함께 입력해야 합니다. 버튼 이름을 입력하거나 링크를 비워 주세요.':'버튼 이름과 링크는 함께 입력해야 합니다. 링크를 입력하거나 버튼 이름을 비워 주세요.');
 if(new TextEncoder().encode(draft.bodyHtml).length>65536)throw new PopupFieldFailure('message','사진이나 본문 길이를 줄여 주세요.');
 return {title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication,...(draft.bodyHtml?{bodyHtml:draft.bodyHtml}:{})};
}
function toDraft(record:PopupRecord|null):Draft{return {title:record?.title??'',message:record?.message??'',bodyHtml:record?.bodyHtml??'',start:popupUtcToLocal(record?.startsAt??null),end:popupUtcToLocal(record?.endsAt??null),buttonLabel:record?.buttonLabel??'',buttonUrl:record?.buttonUrl??''};}
function recordValue(value:unknown):PopupRecord{
 const v=object(value);if(typeof v.id!=='string'||!UUID.test(v.id)||!Number.isSafeInteger(v.version)||(v.version as number)<1||!['draft','enabled','stopped'].includes(v.publication as string))throw new Error();
 const raw={title:text(v.title,120,480),message:text(v.message,4000,16000,true),...(typeof v.bodyHtml==='string'&&v.bodyHtml?{bodyHtml:text(v.bodyHtml,65536,65536,true)}:{}),startsAt:v.startsAt===null?null:popupUtc(v.startsAt),endsAt:v.endsAt===null?null:popupUtc(v.endsAt),buttonLabel:v.buttonLabel===null?null:text(v.buttonLabel,40,160),buttonUrl:v.buttonUrl===null?null:destination(v.buttonUrl),publication:v.publication as PopupPublication};
 const fields=canonical(toDraft({...raw,id:v.id,version:v.version as number,updatedAt:popupUtc(v.updatedAt)}),raw.publication);
 if(Object.keys(fields).some(key=>fields[key as keyof PopupFields]!==raw[key as keyof PopupFields]))throw new Error();return {...fields,id:v.id,version:v.version as number,updatedAt:popupUtc(v.updatedAt)};
}
function pageValue(value:unknown):PopupPage{
 const v=object(value),op=object(v.operations);if(!Array.isArray(v.items)||v.items.length>20||op.view!==true||['create','edit','stop'].some(k=>typeof op[k]!=='boolean')||op.stop===true&&op.edit!==true)throw new Error();
 const items=v.items.map(recordValue);if(new Set(items.map(item=>item.id)).size!==items.length)throw new Error();
 return {items,operations:{view:true,create:op.create as boolean,edit:op.edit as boolean,stop:op.stop as boolean},asOf:popupUtc(v.asOf)};
}
function initial(value:unknown):PopupPage|null{try{return pageValue(value);}catch{return null;}}
class PopupFailure extends Error{constructor(readonly status:number){super('Popup request failed');}}
async function request(path:string,init:RequestInit,controller:AbortController):Promise<unknown>{
 const signal=controller.signal;let rejectAbort!:(error:PopupFailure)=>void;const aborted=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});const onAbort=()=>rejectAbort(new PopupFailure(503));signal.addEventListener('abort',onAbort,{once:true});const timer=setTimeout(()=>controller.abort(),45000);
 const work=(async()=>{const response=await fetch(path,{...init,credentials:'same-origin',cache:'no-store',redirect:'error',signal});if(response.status!==200)throw new PopupFailure(response.status);if(response.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json'||!response.body)throw new Error();const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;const cancel=()=>{void reader.cancel().catch(()=>{});};signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
  try{for(;;){if(signal.aborted)throw new Error();const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024)throw new Error();chunks.push(value);}}
  finally{signal.removeEventListener('abort',cancel);void reader.cancel().catch(()=>{});reader.releaseLock();}if(signal.aborted)throw new Error();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));})();
 try{return await Promise.race([work,aborted]);}finally{clearTimeout(timer);signal.removeEventListener('abort',onAbort);}
}
function label(record:PopupRecord,asOf:string):string{return record.publication==='draft'?'초안':record.publication==='stopped'?'중단':asOf<record.startsAt!?'예약':asOf>=record.endsAt!?'종료':'노출 중';}
function Preview({fields,onClose}:{fields:PopupFields;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement|null>(null);useEffect(()=>{const element=dialog.current;if(element&&!element.open){try{element.showModal();}catch{element.setAttribute('open','');}}},[]);
 return <dialog ref={dialog} className="popup-workspace__dialog" aria-label="팝업 미리보기" onCancel={event=>{event.preventDefault();onClose();}}><div className="popup-workspace__dialog-heading"><h2>팝업 미리보기</h2><button type="button" className="button" onClick={onClose}>미리보기 닫기</button></div><h3>{fields.title}</h3>{fields.bodyHtml?<PopupRichBody html={fields.bodyHtml}/>:<p className="popup-workspace__copy">{fields.message}</p>}{fields.buttonLabel&&fields.buttonUrl&&<a className="button" href={fields.buttonUrl} target="_blank" rel="noopener noreferrer">{fields.buttonLabel}</a>}<p className="popup-workspace__help">현재 입력한 본문과 이미지를 확인합니다.</p></dialog>;
}
function StopDialog({onClose,onConfirm,disabled}:{onClose:()=>void;onConfirm:()=>void;disabled:boolean}){
 const dialog=useRef<HTMLDialogElement|null>(null);useEffect(()=>{const element=dialog.current;if(element&&!element.open){try{element.showModal();}catch{element.setAttribute('open','');}}},[]);
 return <dialog ref={dialog} aria-label="팝업 중단 확인" className="popup-workspace__dialog" onCancel={event=>{event.preventDefault();onClose();}}><h2>팝업 중단 확인</h2><p>현재 입력한 문구와 기간을 저장하고 사용을 중단합니다. 영구 삭제하지 않습니다.</p><div className="popup-workspace__actions"><button type="button" className="button" onClick={onClose}>취소</button><button type="button" className="button" disabled={disabled} onClick={onConfirm}>중단하기</button></div></dialog>;
}

export function PopupWorkspace({actorLabel,initialPage}:{actorLabel:string;initialPage:PopupPage}){
 const errorId=useId(),fields=useRef<Partial<Record<keyof Draft,HTMLInputElement|HTMLTextAreaElement>>>({});
 const [validation,setValidation]=useState<FieldFeedback|null>(null);
 const [mediaBusy,setMediaBusy]=useState(false);
 const [view,setView]=useState<'list'|'period'>('list'),[loggingOut,setLoggingOut]=useState(false);
 const logoutPending=useRef(false);
 const [comparison,setComparisonState]=useState<Comparison|null>(null),[comparing,setComparing]=useState(false);
 const comparisonRef=useRef<Comparison|null>(null),root=useRef<HTMLDivElement|null>(null),titleInput=useRef<HTMLInputElement|null>(null),compareTrigger=useRef<HTMLButtonElement|null>(null),focusTitle=useRef(false);
 function setComparison(value:Comparison|null){comparisonRef.current=value;setComparisonState(value);}
 const [page,setPage]=useState<PopupPage|null>(()=>initial(initialPage)),[editing,setEditing]=useState<Editing|null>(null),[preview,setPreview]=useState<PopupFields|null>(null),[confirmStop,setConfirmStop]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState<string|null>(()=>initial(initialPage)?null:ERROR),[notice,setNotice]=useState<string|null>(null),[conflict,setConflict]=useState(false),[retry,setRetry]=useState(false),[composing,setComposing]=useState(false);
 const generation=useRef(0),pending=useRef(false),composition=useRef(false),controller=useRef<AbortController|null>(null),attempt=useRef<PopupSaveInput|null>(null),attemptDraft=useRef<Draft|null>(null),stale=useRef(false),current=useRef(initialPage),previewTrigger=useRef<HTMLElement|null>(null),stopTrigger=useRef<HTMLElement|null>(null);
 current.current=initialPage;
 const editorState=useRef({editing,page,conflict}),scope=useRef({source:initialPage,actor:actorLabel});editorState.current={editing,page,conflict};scope.current={source:initialPage,actor:actorLabel};
 useEffect(()=>{setValidation(null);generation.current++;controller.current?.abort();pending.current=false;composition.current=false;attempt.current=null;attemptDraft.current=null;stale.current=false;setPage(initial(initialPage));setEditing(null);setPreview(null);setConfirmStop(false);setBusy(false);setLoading(false);setError(initial(initialPage)?null:ERROR);setNotice(null);setConflict(false);setRetry(false);setComposing(false);setView('list');setComparison(null);setComparing(false);focusTitle.current=false;return()=>{generation.current++;controller.current?.abort();};},[initialPage,actorLabel]);
 useEffect(()=>{if(focusTitle.current&&!conflict&&!comparison){focusTitle.current=false;titleInput.current?.focus();}},[conflict,comparison]);
 const visibleValidation=validation&&validation.editing===editing&&validation.source===initialPage&&validation.actor===actorLabel&&validation.epoch===generation.current?validation:null;
 useLayoutEffect(()=>{if(visibleValidation&&!pending.current&&!logoutPending.current&&!composition.current&&!root.current?.closest('[inert],[aria-disabled=true]'))fields.current[visibleValidation.field]?.focus();},[visibleValidation]);
 function fieldAttributes(field:keyof Draft){return {'aria-invalid':visibleValidation?.field===field?true:undefined,'aria-describedby':visibleValidation?.field===field?errorId+'-'+field:undefined};}
 function fieldError(field:keyof Draft){return visibleValidation?.field===field?<p id={errorId+'-'+field} className="popup-workspace__field-error">{visibleValidation.message}</p>:null;}
 function inputFailed(error:unknown){
  if(editorState.current.editing!==editing||scope.current.source!==initialPage||scope.current.actor!==actorLabel||pending.current||logoutPending.current||composition.current||root.current?.closest('[inert],[aria-disabled=true]'))return;
  setConfirmStop(false);setError(INPUT_ERROR);const state=editorState.current;setValidation(error instanceof PopupFieldFailure&&state.editing?{field:error.field,message:error.message,editing:state.editing,source:scope.current.source,actor:scope.current.actor,epoch:generation.current}:null);
 }
 function failed(error:unknown){setValidation(null);const status=error instanceof PopupFailure?error.status:503;if(status===401||status===403){setComparison(null);focusTitle.current=false;setPage(null);setEditing(null);setPreview(null);setConfirmStop(false);attempt.current=null;attemptDraft.current=null;setError(status===401?'로그인이 필요합니다.':'팝업을 열람하거나 관리할 권한이 없습니다.');}else if(status===409){setComparison(null);setConflict(true);setRetry(false);setError('팝업이 변경되었습니다. 최신 팝업과 비교한 뒤 내 입력을 유지하여 다시 편집할 수 있습니다.');}else {setRetry(Boolean(editing)&&status!==400&&status!==422);setError(status===400||status===422?INPUT_ERROR:editing&&!editing.owner&&attempt.current?.id===null?CREATE_RECOVERY:ERROR);}}
 async function compareLatest(){
  const state=editorState.current,owner=state.editing?.owner;
  if(pending.current||logoutPending.current||composition.current||root.current?.closest('[inert]')||!state.conflict||!owner||!state.page?.operations.edit)return;
  const source=scope.current.source,actor=scope.current.actor,epoch=++generation.current,requestController=new AbortController();controller.current=requestController;pending.current=true;setBusy(true);setComparing(true);setComparison(null);setError(null);setPreview(null);setConfirmStop(false);
  const currentRequest=()=>generation.current===epoch&&scope.current.source===source&&scope.current.actor===actor;
  const active=()=>currentRequest()&&editorState.current.editing===state.editing;
  try{
   const fresh=pageValue(await request('/api/cms/popups',{method:'GET',headers:{Accept:'application/json'}},requestController));
   if(!active()||requestController.signal.aborted)return;
   if(!fresh.operations.edit)throw new PopupFailure(403);
   const latest=fresh.items.find(item=>item.id===owner.id);if(!latest||latest.version<=owner.version||latest.version>=Number.MAX_SAFE_INTEGER)throw new Error();
   if(composition.current||root.current?.closest('[inert]'))throw new Error();
   setComparison({latest,page:fresh,owner,source,actor,epoch});
  }catch(error){if(active()){if(error instanceof PopupFailure&&(error.status===401||error.status===403))failed(error);else setError('최신 팝업을 비교하지 못했습니다. 입력은 유지했습니다. 목록에 해당 팝업이 있고 새 버전인지 확인한 뒤 다시 비교해 주세요.');}}
  finally{if(currentRequest()){pending.current=false;setBusy(false);setComparing(false);controller.current=null;}}
 }
 function currentComparison():Comparison|null{
  const value=comparisonRef.current,state=editorState.current;
  return value&&generation.current===value.epoch&&scope.current.source===value.source&&scope.current.actor===value.actor&&state.conflict&&state.page?.operations.edit&&state.editing?.owner===value.owner&&value.page.operations.edit&&value.latest.id===value.owner.id&&value.latest.version>value.owner.version&&value.latest.version<Number.MAX_SAFE_INTEGER?value:null;
 }
 function keepInput(){
  const value=currentComparison(),state=editorState.current;
  if(!value||pending.current||logoutPending.current||composition.current||root.current?.closest('[inert]'))return;
  if(!window.confirm('최신 팝업 내용을 내 입력으로 바꾸는 편집을 계속할까요? 아직 저장하지 않습니다.'))return;
  if(currentComparison()!==value||editorState.current.editing!==state.editing||pending.current||logoutPending.current||composition.current||root.current?.closest('[inert]'))return;
  attempt.current=null;attemptDraft.current=null;setPage(value.page);setEditing({owner:value.latest,draft:state.editing!.draft});setComparison(null);setConflict(false);setRetry(false);setError(null);setNotice('최신 버전을 기준으로 내 입력을 유지했습니다. 내용을 확인한 뒤 다시 저장해 주세요.');stale.current=true;focusTitle.current=true;
 }
 function closeComparison(){if(pending.current||logoutPending.current||composition.current)return;setComparison(null);compareTrigger.current?.focus();}
 async function refresh(){if(pending.current||logoutPending.current)return;const requestController=new AbortController(),epoch=++generation.current,owner=current.current;controller.current=requestController;pending.current=true;setPage(null);setEditing(null);setPreview(null);setError(null);setNotice(null);setLoading(true);const active=()=>generation.current===epoch&&current.current===owner;
  try{const value=pageValue(await request('/api/cms/popups',{method:'GET',headers:{Accept:'application/json'}},requestController));if(active()&&!requestController.signal.aborted){setPage(value);stale.current=false;setConflict(false);setRetry(false);}}
  catch(error){if(active())failed(error);}finally{if(active()){pending.current=false;setLoading(false);controller.current=null;}}
 }
 function open(owner:PopupRecord|null){if(pending.current||logoutPending.current||!page||(owner?!page.operations.edit:!page.operations.create||page.items.length>=20))return;setValidation(null);setEditing({owner,draft:toDraft(owner)});setError(null);setNotice(null);setConflict(false);setRetry(false);attempt.current=null;attemptDraft.current=null;}
 function unresolvedCreate(){return Boolean(retry&&!editing?.owner&&attempt.current?.id===null&&attemptDraft.current);}
 function changedCreateDraft(){return unresolvedCreate()&&JSON.stringify(editing?.draft)!==JSON.stringify(attemptDraft.current);}
 function change(key:keyof Draft,value:string){if(editorState.current.editing!==editing||scope.current.source!==initialPage||scope.current.actor!==actorLabel||pending.current||logoutPending.current||root.current?.closest('[inert],[aria-disabled=true]')||!page||!editing||(editing.owner?!page.operations.edit:!page.operations.create))return;const recovering=unresolvedCreate();setValidation(null);if(!recovering){attempt.current=null;attemptDraft.current=null;}setEditing(current=>current?{...current,draft:{...current.draft,[key]:value,...(key==='message'?{bodyHtml:''}:{})}}:null);if(!conflict)setError(recovering?CREATE_RECOVERY:null);setNotice(null);if(!recovering)setRetry(false);}
 async function save(publication:PopupPublication,replay=false,forImage=false){
  if(editorState.current.editing!==editing||scope.current.source!==initialPage||scope.current.actor!==actorLabel||pending.current||logoutPending.current||composition.current||root.current?.closest('[inert],[aria-disabled=true]')||conflict||!editing||!page||(editing.owner?!page.operations.edit:!page.operations.create)||publication==='stopped'&&(!editing.owner||!page.operations.stop))return;
  const recoveringCreate=unresolvedCreate();if(replay&&!attempt.current)return;if(recoveringCreate&&!replay&&(changedCreateDraft()||publication!==attempt.current?.publication)){setError(CREATE_RECOVERY);return;}
  let payload:PopupSaveInput;try{if(replay&&attempt.current){payload=attempt.current;}else {const fields={...canonical(forImage&&!editing.draft.message?{...editing.draft,message:'팝업 이미지 안내',bodyHtml:editing.draft.bodyHtml||'<p></p>'}:editing.draft,publication),id:editing.owner?.id??null,version:editing.owner?.version??null};payload=attempt.current&&Object.keys(fields).every(key=>fields[key as keyof typeof fields]===attempt.current![key as keyof PopupSaveInput])?attempt.current:{...fields,mutationId:crypto.randomUUID()};}}catch(error){inputFailed(error);return;}
  setValidation(null);if(payload!==attempt.current)attemptDraft.current=editing.draft;attempt.current=payload;const epoch=++generation.current,owner=current.current,requestController=new AbortController();controller.current=requestController;pending.current=true;setBusy(true);setError(null);setNotice(null);setConfirmStop(false);const active=()=>generation.current===epoch&&current.current===owner;
  try{const saved=recordValue(await request('/api/cms/popups/save',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload)},requestController));if(saved.id!==(payload.id??payload.mutationId)||saved.version!==(payload.version===null?1:payload.version+1)||(['title','message','startsAt','endsAt','buttonLabel','buttonUrl','publication'] as const).some(key=>saved[key]!==payload[key]))throw new Error();if(!active()||requestController.signal.aborted)return;setEditing({owner:saved,draft:recoveringCreate?editing.draft:toDraft(saved)});setNotice(recoveringCreate&&changedCreateDraft()?'원래 생성 요청의 저장을 확인했습니다. 수정한 입력은 아직 저장하지 않았습니다.':'팝업을 저장했습니다.');setRetry(false);attempt.current=null;attemptDraft.current=null;stale.current=true;return saved.id;}
  catch(error){if(active())failed(error);}finally{if(active()){pending.current=false;setBusy(false);controller.current=null;}}
 }
 function back(){if(pending.current||logoutPending.current)return;if(unresolvedCreate()){setError(CREATE_RECOVERY);return;}if(editing&&JSON.stringify(editing.draft)!==JSON.stringify(toDraft(editing.owner))&&!window.confirm('저장하지 않은 입력이 있습니다. 목록으로 돌아갈까요?'))return;setValidation(null);setComparison(null);setEditing(null);setError(null);setNotice(null);setConflict(false);setRetry(false);attempt.current=null;attemptDraft.current=null;if(stale.current)void refresh();}
 function showPreview(fields:PopupFields,trigger:HTMLElement){if(scope.current.source!==initialPage||scope.current.actor!==actorLabel||pending.current||logoutPending.current||composition.current||root.current?.closest('[inert],[aria-disabled=true]'))return;previewTrigger.current=trigger;setPreview(fields);}
 function closePreview(){setPreview(null);previewTrigger.current?.focus();}
 function closeStop(){setConfirmStop(false);stopTrigger.current?.focus();}
 const canWrite=Boolean(page&&editing&&(editing.owner?page.operations.edit:page.operations.create));
 const hasUnsavedInput=Boolean(canWrite&&editing&&JSON.stringify(editing.draft)!==JSON.stringify(toDraft(editing.owner)));
 useEffect(()=>{
  if(!hasUnsavedInput)return;
  const owner=scope.current;
  const warn=(event:BeforeUnloadEvent)=>{
   // A queued listener must check the current draft after its authority is cleared,
   // even before passive effect cleanup removes the old registration.
   if(logoutPending.current||!root.current?.isConnected||scope.current.source!==owner.source||scope.current.actor!==owner.actor)return;
   const state=editorState.current,draft=state.editing;
   if(!state.page||!draft||!(draft.owner?state.page.operations.edit:state.page.operations.create)||JSON.stringify(draft.draft)===JSON.stringify(toDraft(draft.owner)))return;
   event.preventDefault();event.returnValue='';
  };
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
 },[hasUnsavedInput]);
 return <div ref={root} className="popup-workspace"><header className="popup-workspace__header"><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a><nav aria-label="관리 화면"><a href="/admin/popups" aria-current="page">팝업 관리</a><a href="/admin">콘텐츠 관리</a><a href="/admin/dashboard">대시보드</a></nav><div className="popup-workspace__actor">{page&&<span>{actorLabel}</span>}<EntryLogout blocked={busy||loading||composing||mediaBusy} onBeforeLogout={()=>{
   if(pending.current||composition.current||logoutPending.current)return false;
   return !hasUnsavedInput||window.confirm('저장하지 않은 입력이 있습니다. 로그아웃할까요?');
  }} onBusyChange={value=>{logoutPending.current=value;setLoggingOut(value);if(value){setPreview(null);setConfirmStop(false);}}}/></div></header>
  <main id="main" className="popup-workspace__main"><h1>팝업 관리</h1><p className="popup-workspace__help">본문 서식과 사진을 편집하고 노출 기간을 설정합니다. 사진은 해당 팝업에 저장되며 사용 기간에만 공개됩니다.</p>
   {loading&&<p role="status" aria-label="팝업 목록 상태">팝업을 불러오는 중…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   {editing&&page?<><button type="button" className="button" disabled={busy||loggingOut||mediaBusy} onClick={back}>목록으로</button><h2>{editing.owner?(canWrite?'팝업 편집':'팝업 확인'):'새 팝업'}</h2>{editing.owner&&<p className="popup-workspace__help">기록 버전 {editing.owner.version}</p>}
    {conflict&&editing.owner&&canWrite&&<div className="popup-workspace__actions"><button ref={compareTrigger} type="button" className="button" disabled={busy||loggingOut||composing} onClick={()=>void compareLatest()}>최신 팝업과 비교</button></div>}
    {comparison&&currentComparison()===comparison&&<section className="popup-workspace__comparison" aria-label="최신 팝업과 내 입력 비교"><h3>최신 팝업과 내 입력 비교</h3><p className="popup-workspace__help">편집 기준 버전 {comparison.owner.version} · 최신 버전 {comparison.latest.version} · 최신 기록의 상태와 입력을 확인해 주세요.</p><p className="popup-workspace__help">최신 수정 시각: <time dateTime={comparison.latest.updatedAt}>{FORMAT.format(new Date(comparison.latest.updatedAt))}</time> · 한국시간 UTC+09:00</p>
      <dl>{([['팝업 제목',comparison.latest.title,editing.draft.title],['안내 문구',comparison.latest.message,editing.draft.message],['노출 시작 일시',toDraft(comparison.latest).start||'미정',editing.draft.start||'미정'],['노출 종료 일시',toDraft(comparison.latest).end||'미정',editing.draft.end||'미정'],['버튼 이름',comparison.latest.buttonLabel??'없음',editing.draft.buttonLabel||'없음'],['버튼 링크',comparison.latest.buttonUrl??'없음',editing.draft.buttonUrl||'없음']] as const).map(([field,saved,mine])=><div key={field}><dt>{field}</dt><dd><span>서버에 저장된 최신 값</span><p>{saved}</p></dd><dd><span>내 입력</span><p>{mine}</p></dd></div>)}</dl><p>최신 기록 상태: <strong>{label(comparison.latest,comparison.page.asOf)}</strong></p><p className="popup-workspace__help">최신 버전을 기준으로 내 입력을 유지합니다. 저장할 상태는 편집 화면에서 다시 선택하며, 지금은 저장하지 않습니다.</p>
      <div className="popup-workspace__actions"><button type="button" className="button popup-workspace__primary" disabled={busy||loggingOut||composing} onClick={keepInput}>내 입력을 유지하여 다시 편집</button><button type="button" className="button" disabled={busy||loggingOut||composing} onClick={closeComparison}>비교 닫기</button></div>
    </section>}
    <form className="popup-workspace__form" aria-label="팝업 편집" aria-busy={busy} onSubmit={event=>{event.preventDefault();void save(editing.owner?.publication??'draft');}} onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={()=>{composition.current=false;setComposing(false);}}>
     <fieldset disabled={busy||loggingOut||mediaBusy}><label>팝업 제목<input ref={element=>{titleInput.current=element;fields.current.title=element??undefined;}} {...fieldAttributes('title')} type="text" maxLength={240} readOnly={!canWrite} value={editing.draft.title} onChange={event=>change('title',event.target.value)}/></label>{fieldError('title')}<PopupRichEditor html={editing.draft.bodyHtml} plain={editing.draft.message} popupId={editing.owner?.id??null} disabled={!canWrite||busy||loggingOut} onChange={(html,text)=>{change('message',text);change('bodyHtml',html);}} onEnsureSaved={()=>save('draft',false,true)} onBusyChange={setMediaBusy}/><details><summary>텍스트 직접 입력</summary><label>안내 문구<textarea ref={element=>{fields.current.message=element??undefined;}} {...fieldAttributes('message')} rows={7} maxLength={8000} readOnly={!canWrite} value={editing.draft.message} onChange={event=>change('message',event.target.value)}/></label></details>{fieldError('message')}<p className="popup-workspace__help">제목 {Array.from(editing.draft.title.replace(/^ +| +$/g,'')).length} / 120자 · 안내 문구 {Array.from(editing.draft.message).length} / 4000자</p>
      <div className="popup-workspace__dates"><div><label>노출 시작 일시<input ref={element=>{fields.current.start=element??undefined;}} {...fieldAttributes('start')} type="datetime-local" step={1} readOnly={!canWrite} value={editing.draft.start} onChange={event=>change('start',event.target.value)}/></label>{fieldError('start')}</div><div><label>노출 종료 일시<input ref={element=>{fields.current.end=element??undefined;}} {...fieldAttributes('end')} type="datetime-local" step={1} readOnly={!canWrite} value={editing.draft.end} onChange={event=>change('end',event.target.value)}/></label>{fieldError('end')}</div></div><p className="popup-workspace__help">한국시간 · Asia/Seoul · UTC+09:00. 사용 상태는 시작과 종료가 모두 필요하며 기간은 최대 366일입니다.</p>
      <div className="popup-workspace__cta"><div><label>버튼 이름 (선택)<input ref={element=>{fields.current.buttonLabel=element??undefined;}} {...fieldAttributes('buttonLabel')} type="text" maxLength={80} readOnly={!canWrite} value={editing.draft.buttonLabel} onChange={event=>change('buttonLabel',event.target.value)}/></label>{fieldError('buttonLabel')}</div><div><label>버튼 링크 (선택)<input ref={element=>{fields.current.buttonUrl=element??undefined;}} {...fieldAttributes('buttonUrl')} type="text" maxLength={2000} readOnly={!canWrite} value={editing.draft.buttonUrl} onChange={event=>change('buttonUrl',event.target.value)}/></label>{fieldError('buttonUrl')}</div></div><p className="popup-workspace__help">선택 버튼의 이름과 링크를 함께 입력합니다. 사이트 경로(/로 시작) 또는 HTTPS 주소를 사용할 수 있습니다.</p>
      <div className="popup-workspace__actions"><button type="button" className="button" disabled={composing} onClick={event=>{try{showPreview(canonical(editing.draft,editing.owner?.publication==='enabled'?'draft':editing.owner?.publication??'draft'),event.currentTarget);}catch(error){inputFailed(error);}}}>미리보기</button>{canWrite&&<><button type="button" className="button" disabled={composing||conflict||unresolvedCreate()&&(changedCreateDraft()||attempt.current?.publication!=='draft')} onClick={()=>void save('draft')}>초안 저장</button><button type="button" className="button popup-workspace__primary" disabled={composing||conflict||unresolvedCreate()&&(changedCreateDraft()||attempt.current?.publication!=='enabled')} onClick={()=>void save('enabled')}>사용 상태로 저장</button>{editing.owner&&page.operations.stop&&<button type="button" className="button" disabled={composing||conflict} onClick={event=>{stopTrigger.current=event.currentTarget;setConfirmStop(true);}}>팝업 중단</button>}{retry&&!conflict&&<button type="button" className="button" disabled={composing} onClick={()=>void save(attempt.current?.publication??'draft',true)}>같은 요청 다시 시도</button>}</>}</div>
     </fieldset>
    </form>{busy&&<p role="status" aria-label={comparing?'팝업 비교 상태':'팝업 저장 상태'}><span className="popup-workspace__spinner" aria-hidden="true"/>{comparing?'최신 팝업을 비교하는 중…':'팝업을 저장하는 중…'}</p>}
   </>:!loading&&<><div className="popup-workspace__list-actions"><button type="button" className="button" onClick={()=>void refresh()}>{error?'팝업 다시 불러오기':'팝업 새로고침'}</button>{page?.operations.create&&page.items.length<20&&<button type="button" className="button popup-workspace__primary" onClick={()=>open(null)}>새 팝업</button>}</div>{page&&<><div className="popup-workspace__list-actions" role="group" aria-label="팝업 보기 방식"><button type="button" className="button" aria-pressed={view==='list'} onClick={()=>{if(!pending.current)setView('list');}}>최근 수정 목록</button><button type="button" className="button" aria-pressed={view==='period'} onClick={()=>{if(!pending.current)setView('period');}}>노출 기간 보기</button></div><p className="popup-workspace__help">총 {page.items.length}개 · 최근 수정순 · 기준 시각 <time dateTime={page.asOf}>{FORMAT.format(new Date(page.asOf))}</time> · Asia/Seoul · UTC+09:00</p>{view==='period'?<PopupExposureOverview page={page} disabled={busy||loading} onPreview={showPreview} onEdit={page.operations.edit?open:undefined}/>:<CmsRemoteDataGrid resource="popups" parseRow={recordValue} statusOptions={[{value:'draft',label:'초안'},{value:'enabled',label:'사용'},{value:'stopped',label:'중단'}]} meta={{canEdit:page.operations.edit,onEdit:open,onPreview:showPreview}} data={page.items} columns={[
 {accessorKey:'title',header:'제목',cell:({row:{original:item}})=><strong>{item.title}</strong>},
 {accessorKey:'publication',header:'상태',cell:({row:{original:item}})=><span className={"popup-workspace__badge popup-workspace__badge--"+item.publication}>{label(item,page.asOf)}</span>},
 {id:'period',accessorFn:item=>item.startsAt,header:"노출 기간",cell:({row:{original:item}})=>item.startsAt&&item.endsAt?<><time dateTime={item.startsAt}>{FORMAT.format(new Date(item.startsAt))}</time><br/><time dateTime={item.endsAt}>{FORMAT.format(new Date(item.endsAt))}</time></>:'날짜 미정'},
 {accessorKey:'updatedAt',header:'수정일',cell:({row:{original:item}})=><time dateTime={item.updatedAt}>{FORMAT.format(new Date(item.updatedAt))}</time>},
 {id:'actions',header:'관리',cell:PopupGridActions},
 ]} getRowId={item=>item.id} rowAttributes={item=>({"data-popup-id":item.id})} label="팝업 목록" emptyMessage="등록된 팝업이 없습니다."/>}</>}</>}
   {preview&&<Preview fields={preview} onClose={closePreview}/>} {confirmStop&&<StopDialog onClose={closeStop} onConfirm={()=>void save('stopped')} disabled={busy||composing}/>}
  </main></div>;
}
