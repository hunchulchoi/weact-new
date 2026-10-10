'use client';
import {useEffect,useRef,useState} from 'react';
import type {PopupFields,PopupPage,PopupPublication,PopupRecord,PopupSaveInput} from '@/contracts/popups';
import {popupLocalToUtc,popupUtc,popupUtcToLocal} from '@/lib/popup-time';
import {EntryLogout} from './EntryLogout';
import {PopupExposureOverview} from './PopupExposureOverview';
import './popup-workspace.css';
type Draft={title:string;message:string;start:string;end:string;buttonLabel:string;buttonUrl:string};
type Editing={owner:PopupRecord|null;draft:Draft};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ERROR='팝업을 불러오거나 저장하지 못했습니다. 입력을 유지했습니다. 다시 시도해 주세요.';
const INPUT_ERROR='제목·안내 문구와 노출 기간, 선택 버튼의 입력을 확인해 주세요.';
const FORMAT=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value as Record<string,unknown>;}
function text(value:unknown,max:number,bytes:number,multiline=false):string{if(typeof value!=='string'||!value.isWellFormed()||Array.from(value).length>max||new TextEncoder().encode(value).length>bytes||(multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))throw new Error();return value;}
function destination(value:unknown):string{
 if(typeof value!=='string'||value.length>2000||!value.length||/[^\x21-\x7e]|\\|%(?![a-f0-9]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(value))throw new Error();
 const relative=value.startsWith('/')&&!value.startsWith('//');if(!relative&&!/^https:\/\//i.test(value))throw new Error();
 const parsed=new URL(value,'https://weact-new.devfor.link');if(parsed.protocol!=='https:'||!parsed.hostname||parsed.username||parsed.password||relative&&parsed.origin!=='https://weact-new.devfor.link')throw new Error();return value;
}
function canonical(draft:Draft,publication:PopupPublication):PopupFields{
 const title=text(draft.title,10000,40000).replace(/^ +| +$/g,''),message=draft.message.replace(/\r\n?/g,'\n');text(title,120,480);text(message,4000,16000,true);if(!title.length||!message.length)throw new Error();
 const startsAt=popupLocalToUtc(draft.start),endsAt=popupLocalToUtc(draft.end);
 if((startsAt===null)!==(endsAt===null)||publication==='enabled'&&startsAt===null||startsAt&&endsAt&&(endsAt<=startsAt||new Date(endsAt).valueOf()-new Date(startsAt).valueOf()>366*86400000))throw new Error();
 const label=text(draft.buttonLabel,10000,40000).replace(/^ +| +$/g,''),buttonLabel=label===''?null:text(label,40,160),buttonUrl=draft.buttonUrl===''?null:destination(draft.buttonUrl);
 if((buttonLabel===null)!==(buttonUrl===null))throw new Error();return {title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication};
}
function toDraft(record:PopupRecord|null):Draft{return {title:record?.title??'',message:record?.message??'',start:popupUtcToLocal(record?.startsAt??null),end:popupUtcToLocal(record?.endsAt??null),buttonLabel:record?.buttonLabel??'',buttonUrl:record?.buttonUrl??''};}
function recordValue(value:unknown):PopupRecord{
 const v=object(value);if(typeof v.id!=='string'||!UUID.test(v.id)||!Number.isSafeInteger(v.version)||(v.version as number)<1||!['draft','enabled','stopped'].includes(v.publication as string))throw new Error();
 const raw={title:text(v.title,120,480),message:text(v.message,4000,16000,true),startsAt:v.startsAt===null?null:popupUtc(v.startsAt),endsAt:v.endsAt===null?null:popupUtc(v.endsAt),buttonLabel:v.buttonLabel===null?null:text(v.buttonLabel,40,160),buttonUrl:v.buttonUrl===null?null:destination(v.buttonUrl),publication:v.publication as PopupPublication};
 const fields=canonical(toDraft({...raw,id:v.id,version:v.version as number,updatedAt:popupUtc(v.updatedAt)}),raw.publication);
 if(Object.keys(fields).some(key=>fields[key as keyof PopupFields]!==raw[key as keyof PopupFields]))throw new Error();return {...fields,id:v.id,version:v.version as number,updatedAt:popupUtc(v.updatedAt)};
}
function pageValue(value:unknown):PopupPage{
 const v=object(value),op=object(v.operations);if(!Array.isArray(v.items)||v.items.length>20||op.view!==true||['create','edit','stop'].some(k=>typeof op[k]!=='boolean')||op.stop===true&&op.edit!==true)throw new Error();
 const items=v.items.map(recordValue);if(new Set(items.map(item=>item.id)).size!==items.length)throw new Error();items.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id));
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
 return <dialog ref={dialog} className="popup-workspace__dialog" aria-label="팝업 미리보기" onCancel={event=>{event.preventDefault();onClose();}}><div className="popup-workspace__dialog-heading"><h2>팝업 미리보기</h2><button type="button" className="button" onClick={onClose}>미리보기 닫기</button></div><h3>{fields.title}</h3><p className="popup-workspace__copy">{fields.message}</p>{fields.buttonLabel&&fields.buttonUrl&&<a className="button" href={fields.buttonUrl} target="_blank" rel="noopener noreferrer">{fields.buttonLabel}</a>}<p className="popup-workspace__help">문구 미리보기입니다. 공개 사이트 노출 연결은 후속 작업입니다.</p></dialog>;
}
function StopDialog({onClose,onConfirm,disabled}:{onClose:()=>void;onConfirm:()=>void;disabled:boolean}){
 const dialog=useRef<HTMLDialogElement|null>(null);useEffect(()=>{const element=dialog.current;if(element&&!element.open){try{element.showModal();}catch{element.setAttribute('open','');}}},[]);
 return <dialog ref={dialog} aria-label="팝업 중단 확인" className="popup-workspace__dialog" onCancel={event=>{event.preventDefault();onClose();}}><h2>팝업 중단 확인</h2><p>현재 입력한 문구와 기간을 저장하고 사용을 중단합니다. 영구 삭제하지 않습니다.</p><div className="popup-workspace__actions"><button type="button" className="button" onClick={onClose}>취소</button><button type="button" className="button" disabled={disabled} onClick={onConfirm}>중단하기</button></div></dialog>;
}

export function PopupWorkspace({actorLabel,initialPage}:{actorLabel:string;initialPage:PopupPage}){
 const [view,setView]=useState<'list'|'period'>('list'),[loggingOut,setLoggingOut]=useState(false);
 const logoutPending=useRef(false);
 const [page,setPage]=useState<PopupPage|null>(()=>initial(initialPage)),[editing,setEditing]=useState<Editing|null>(null),[preview,setPreview]=useState<PopupFields|null>(null),[confirmStop,setConfirmStop]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState<string|null>(()=>initial(initialPage)?null:ERROR),[notice,setNotice]=useState<string|null>(null),[conflict,setConflict]=useState(false),[retry,setRetry]=useState(false),[composing,setComposing]=useState(false);
 const generation=useRef(0),pending=useRef(false),composition=useRef(false),controller=useRef<AbortController|null>(null),attempt=useRef<PopupSaveInput|null>(null),stale=useRef(false),current=useRef(initialPage),previewTrigger=useRef<HTMLElement|null>(null),stopTrigger=useRef<HTMLElement|null>(null);
 current.current=initialPage;
 useEffect(()=>{generation.current++;controller.current?.abort();pending.current=false;composition.current=false;attempt.current=null;stale.current=false;setView('list');setPage(initial(initialPage));setEditing(null);setPreview(null);setConfirmStop(false);setBusy(false);setLoading(false);setError(initial(initialPage)?null:ERROR);setNotice(null);setConflict(false);setRetry(false);setComposing(false);return()=>{generation.current++;controller.current?.abort();};},[initialPage]);
 function failed(error:unknown){const status=error instanceof PopupFailure?error.status:503;if(status===401||status===403){setPage(null);setEditing(null);setPreview(null);setConfirmStop(false);attempt.current=null;setError(status===401?'로그인이 필요합니다.':'팝업을 열람하거나 관리할 권한이 없습니다.');}else if(status===409){setConflict(true);setRetry(false);setError('팝업이 변경되었습니다. 입력을 보관한 뒤 목록을 다시 불러오고 해당 팝업을 다시 열어 주세요.');}else {setRetry(Boolean(editing)&&status!==400&&status!==422);setError(status===400||status===422?INPUT_ERROR:ERROR);}}
 async function refresh(){if(pending.current||logoutPending.current)return;const requestController=new AbortController(),epoch=++generation.current,owner=current.current;controller.current=requestController;pending.current=true;setPage(null);setEditing(null);setPreview(null);setError(null);setNotice(null);setLoading(true);const active=()=>generation.current===epoch&&current.current===owner;
  try{const value=pageValue(await request('/api/cms/popups',{method:'GET',headers:{Accept:'application/json'}},requestController));if(active()&&!requestController.signal.aborted){setPage(value);stale.current=false;setConflict(false);setRetry(false);}}
  catch(error){if(active())failed(error);}finally{if(active()){pending.current=false;setLoading(false);controller.current=null;}}
 }
 function open(owner:PopupRecord|null){if(pending.current||logoutPending.current||!page||(owner?!page.operations.edit:!page.operations.create||page.items.length>=20))return;setEditing({owner,draft:toDraft(owner)});setError(null);setNotice(null);setConflict(false);setRetry(false);attempt.current=null;}
 function change(key:keyof Draft,value:string){if(logoutPending.current||!page||!editing||(editing.owner?!page.operations.edit:!page.operations.create))return;attempt.current=null;setEditing(current=>current?{...current,draft:{...current.draft,[key]:value}}:null);if(!conflict)setError(null);setNotice(null);setRetry(false);}
 async function save(publication:PopupPublication,replay=false){
  if(pending.current||logoutPending.current||composition.current||conflict||!editing||!page||(editing.owner?!page.operations.edit:!page.operations.create)||publication==='stopped'&&(!editing.owner||!page.operations.stop))return;
  let payload:PopupSaveInput;try{const fields={...canonical(editing.draft,publication),id:editing.owner?.id??null,version:editing.owner?.version??null};payload=attempt.current&&(replay||Object.keys(fields).every(key=>fields[key as keyof typeof fields]===attempt.current![key as keyof PopupSaveInput]))?attempt.current:{...fields,mutationId:crypto.randomUUID()};}catch{setError(INPUT_ERROR);return;}
  attempt.current=payload;const epoch=++generation.current,owner=current.current,requestController=new AbortController();controller.current=requestController;pending.current=true;setBusy(true);setError(null);setNotice(null);setConfirmStop(false);const active=()=>generation.current===epoch&&current.current===owner;
  try{const saved=recordValue(await request('/api/cms/popups/save',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload)},requestController));if(saved.id!==(payload.id??payload.mutationId)||saved.version!==(payload.version===null?1:payload.version+1)||(['title','message','startsAt','endsAt','buttonLabel','buttonUrl','publication'] as const).some(key=>saved[key]!==payload[key]))throw new Error();if(!active()||requestController.signal.aborted)return;setEditing({owner:saved,draft:toDraft(saved)});setNotice('팝업을 저장했습니다.');setRetry(false);attempt.current=null;stale.current=true;}
  catch(error){if(active())failed(error);}finally{if(active()){pending.current=false;setBusy(false);controller.current=null;}}
 }
 function back(){if(pending.current||logoutPending.current)return;if(editing&&JSON.stringify(editing.draft)!==JSON.stringify(toDraft(editing.owner))&&!window.confirm('저장하지 않은 입력이 있습니다. 목록으로 돌아갈까요?'))return;setEditing(null);setError(null);setNotice(null);setConflict(false);setRetry(false);attempt.current=null;if(stale.current)void refresh();}
 function showPreview(fields:PopupFields,trigger:HTMLElement){if(logoutPending.current)return;previewTrigger.current=trigger;setPreview(fields);}
 function closePreview(){setPreview(null);previewTrigger.current?.focus();}
 function closeStop(){setConfirmStop(false);stopTrigger.current?.focus();}
 const canWrite=Boolean(page&&editing&&(editing.owner?page.operations.edit:page.operations.create));
 const hasUnsavedInput=Boolean(canWrite&&editing&&JSON.stringify(editing.draft)!==JSON.stringify(toDraft(editing.owner)));
 useEffect(()=>{
  if(!hasUnsavedInput)return;
  const warn=(event:BeforeUnloadEvent)=>{if(logoutPending.current)return;event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
 },[hasUnsavedInput]);
 return <div className="popup-workspace"><header className="popup-workspace__header"><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a><nav aria-label="관리 화면"><a href="/admin/popups" aria-current="page">팝업 관리</a><a href="/admin">콘텐츠 관리</a><a href="/admin/dashboard">대시보드</a></nav><div className="popup-workspace__actor">{page&&<span>{actorLabel}</span>}<EntryLogout blocked={busy||loading||composing} onBeforeLogout={()=>{
   if(pending.current||composition.current||logoutPending.current)return false;
   return !hasUnsavedInput||window.confirm('저장하지 않은 입력이 있습니다. 로그아웃할까요?');
  }} onBusyChange={value=>{logoutPending.current=value;setLoggingOut(value);if(value){setPreview(null);setConfirmStop(false);}}}/></div></header>
  <main id="main" className="popup-workspace__main"><h1>팝업 관리</h1><p className="popup-workspace__help">제목과 안내 문구는 일반 텍스트로 입력합니다. 문구 관리와 미리보기 단계이며 공개 사이트 노출 연결은 후속 작업입니다.</p>
   {loading&&<p role="status" aria-label="팝업 목록 상태">팝업을 불러오는 중…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   {editing&&page?<><button type="button" className="button" disabled={busy||loggingOut} onClick={back}>목록으로</button><h2>{editing.owner?(canWrite?'팝업 편집':'팝업 확인'):'새 팝업'}</h2>{editing.owner&&<p className="popup-workspace__help">기록 버전 {editing.owner.version}</p>}
    <form className="popup-workspace__form" aria-label="팝업 편집" aria-busy={busy} onSubmit={event=>{event.preventDefault();void save(editing.owner?.publication??'draft');}} onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={()=>{composition.current=false;setComposing(false);}}>
     <fieldset disabled={busy||loggingOut}><label>팝업 제목<input type="text" maxLength={240} readOnly={!canWrite} value={editing.draft.title} onChange={event=>change('title',event.target.value)}/></label><label>안내 문구<textarea rows={7} maxLength={8000} readOnly={!canWrite} value={editing.draft.message} onChange={event=>change('message',event.target.value)}/></label><p className="popup-workspace__help">제목 {Array.from(editing.draft.title.replace(/^ +| +$/g,'')).length} / 120자 · 안내 문구 {Array.from(editing.draft.message).length} / 4000자</p>
      <div className="popup-workspace__dates"><label>노출 시작 일시<input type="datetime-local" step={1} readOnly={!canWrite} value={editing.draft.start} onChange={event=>change('start',event.target.value)}/></label><label>노출 종료 일시<input type="datetime-local" step={1} readOnly={!canWrite} value={editing.draft.end} onChange={event=>change('end',event.target.value)}/></label></div><p className="popup-workspace__help">한국시간 · Asia/Seoul · UTC+09:00. 사용 상태는 시작과 종료가 모두 필요하며 기간은 최대 366일입니다.</p>
      <div className="popup-workspace__cta"><label>버튼 이름 (선택)<input type="text" maxLength={80} readOnly={!canWrite} value={editing.draft.buttonLabel} onChange={event=>change('buttonLabel',event.target.value)}/></label><label>버튼 링크 (선택)<input type="text" maxLength={2000} readOnly={!canWrite} value={editing.draft.buttonUrl} onChange={event=>change('buttonUrl',event.target.value)}/></label></div><p className="popup-workspace__help">선택 버튼의 이름과 링크를 함께 입력합니다. 사이트 경로(/로 시작) 또는 HTTPS 주소를 사용할 수 있습니다.</p>
      <div className="popup-workspace__actions"><button type="button" className="button" disabled={composing} onClick={event=>{try{showPreview(canonical(editing.draft,editing.owner?.publication==='enabled'?'draft':editing.owner?.publication??'draft'),event.currentTarget);}catch{setError(INPUT_ERROR);}}}>미리보기</button>{canWrite&&<><button type="button" className="button" disabled={composing||conflict} onClick={()=>void save('draft')}>초안 저장</button><button type="button" className="button popup-workspace__primary" disabled={composing||conflict} onClick={()=>void save('enabled')}>사용 상태로 저장</button>{editing.owner&&page.operations.stop&&<button type="button" className="button" disabled={composing||conflict} onClick={event=>{stopTrigger.current=event.currentTarget;setConfirmStop(true);}}>팝업 중단</button>}{retry&&!conflict&&<button type="button" className="button" disabled={composing} onClick={()=>void save(attempt.current?.publication??'draft',true)}>같은 요청 다시 시도</button>}</>}</div>
     </fieldset>
    </form>{busy&&<p role="status" aria-label="팝업 저장 상태"><span className="popup-workspace__spinner" aria-hidden="true"/>팝업을 저장하는 중…</p>}
   </>:!loading&&<><div className="popup-workspace__list-actions"><button type="button" className="button" onClick={()=>void refresh()}>{error?'팝업 다시 불러오기':'팝업 새로고침'}</button>{page?.operations.create&&page.items.length<20&&<button type="button" className="button popup-workspace__primary" onClick={()=>open(null)}>새 팝업</button>}</div>{page&&<><div className="popup-workspace__list-actions" role="group" aria-label="팝업 보기 방식"><button type="button" className="button" aria-pressed={view==='list'} onClick={()=>{if(!pending.current)setView('list');}}>최근 수정 목록</button><button type="button" className="button" aria-pressed={view==='period'} onClick={()=>{if(!pending.current)setView('period');}}>노출 기간 보기</button></div><p className="popup-workspace__help">총 {page.items.length}개 · 최근 수정순 · 기준 시각 <time dateTime={page.asOf}>{FORMAT.format(new Date(page.asOf))}</time> · Asia/Seoul · UTC+09:00</p>{view==='period'?<PopupExposureOverview page={page} disabled={busy||loading} onPreview={showPreview} onEdit={page.operations.edit?open:undefined}/>:page.items.length===0?<p>등록된 팝업이 없습니다.</p>:<ol className="popup-workspace__list">{page.items.map(item=><li key={item.id} data-popup-id={item.id}><div><h2>{item.title}</h2><p className="popup-workspace__help">수정 <time dateTime={item.updatedAt}>{FORMAT.format(new Date(item.updatedAt))}</time></p>{item.startsAt&&item.endsAt&&<p className="popup-workspace__help">{FORMAT.format(new Date(item.startsAt))} ~ {FORMAT.format(new Date(item.endsAt))}</p>}</div><span className={'popup-workspace__badge popup-workspace__badge--'+item.publication}>{label(item,page.asOf)}</span><div className="popup-workspace__row-actions">{page.operations.edit&&<button type="button" className="button" aria-label={item.title+' 편집'} onClick={()=>open(item)}>편집</button>}<button type="button" className="button" aria-label={item.title+' 미리보기'} onClick={event=>showPreview(item,event.currentTarget)}>미리보기</button></div></li>)}</ol>}</>}</>}
   {preview&&<Preview fields={preview} onClose={closePreview}/>} {confirmStop&&<StopDialog onClose={closeStop} onConfirm={()=>void save('stopped')} disabled={busy||composing}/>}
  </main></div>;
}
