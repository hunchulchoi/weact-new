'use client';
import {useEffect,useRef,useState} from 'react';
import type {EditorDocument} from '@/contracts/cms';
import type {EditorVisibilityInput} from '@/contracts/cms-visibility';
import {EditorRequestError} from '@/lib/editor/request-error';
import './VisibilityActions.css';
type Intent=EditorVisibilityInput['intent'];
type Props={document:EditorDocument;blocked:boolean;dirty:boolean;onAction:(input:EditorVisibilityInput,signal:AbortSignal)=>Promise<void>};
const LABELS:Record<Intent,string>={private:'비공개로 전환',draft:'초안으로 전환',schedule:'예약 게시',cancelSchedule:'예약 취소'};
const ERRORS:Record<string,string>={AUTH_REQUIRED:'세션이 만료되었습니다. 현재 입력을 유지했으니 다시 로그인해 주세요.',FORBIDDEN:'공개 상태를 변경할 권한이 없습니다. 현재 입력은 유지됩니다.',NOT_FOUND:'글을 찾을 수 없습니다. 현재 입력은 유지됩니다.',CONFLICT:'글이 변경되었습니다. 현재 입력을 유지했으니 최신 글을 확인해 주세요.',INVALID_REQUEST:'예약 일시와 공개 상태를 확인해 주세요. 현재 입력은 유지됩니다.'};
// Round-trip local components rejects impossible calendar values and DST gaps.
export function scheduledUtc(value:string,now=Date.now()):string|null{
 const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);if(!match)return null;
 const parts=match.slice(1).map(v=>Number(v??0)),[year,month,day,hour,minute,second]=parts;
 if(year<1000 || year>9999)return null;
 const date=new Date(year,month-1,day,hour,minute,second);
 if(!Number.isFinite(date.getTime()) || date.getTime()<=now || [date.getFullYear(),date.getMonth()+1,date.getDate(),date.getHours(),date.getMinutes(),date.getSeconds()].some((part,i)=>part!==parts[i]))return null;
 const utc=date.toISOString().replace('.000Z','Z');return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(utc)?utc:null;
}
function allowed(document:EditorDocument,intent:Intent){
 if(document.operations.view!==true || document.visibility?.[intent]!==true)return false;
 return intent==='private'?['draft','publish'].includes(document.status):intent==='draft'?document.status==='private':intent==='schedule'?document.status==='draft':document.status==='future' && typeof document.scheduledAt==='string';
}
export function VisibilityActions({document,blocked,dirty,onAction}:Props){
 const [time,setTime]=useState(''),[busy,setBusy]=useState<Intent|null>(null),[error,setError]=useState<string|null>(null),[timezone,setTimezone]=useState('브라우저 현지 시간'),[scheduledDisplay,setScheduledDisplay]=useState('');
 const active=useRef<AbortController|null>(null),inFlight=useRef(false),sequence=useRef(0),mounted=useRef(true),pending=useRef<{hash:string;mutationId:string}|null>(null);
 useEffect(()=>{setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || '브라우저 현지 시간');},[]);
 useEffect(()=>{setScheduledDisplay(document.status==='future' && document.scheduledAt?new Date(document.scheduledAt).toLocaleString('ko-KR'):'');},[document.status,document.scheduledAt]);
 useEffect(()=>{mounted.current=true;sequence.current++;active.current?.abort();inFlight.current=false;pending.current=null;setBusy(null);setError(null);setTime('');return()=>{mounted.current=false;sequence.current++;active.current?.abort();};},[document.id,document.resource,document.version]);
 async function change(intent:Intent){
  if(!allowed(document,intent) || blocked || inFlight.current)return;
  const scheduledAt=intent==='schedule'?scheduledUtc(time,0):null;
  const payload=intent==='schedule'?{id:document.id,resource:document.resource,version:document.version,intent,scheduledAt:scheduledAt!}:{id:document.id,resource:document.resource,version:document.version,intent};
  const hash=JSON.stringify(payload);
  // A previous ambiguous attempt may have committed: replay its receipt even
  // after the scheduled time passes. New payloads still need a future date.
  if(intent==='schedule' && (!scheduledAt || (Date.parse(scheduledAt)<=Date.now() && pending.current?.hash!==hash))){setError('올바른 미래 예약 일시를 입력해 주세요.');return;}
  const detail=intent==='private'?'이 글을 비공개로 전환할까요? 홈페이지에 공개되지 않습니다.':intent==='draft'?'이 글을 초안으로 전환할까요? 홈페이지에 공개되지 않습니다.':intent==='cancelSchedule'?'예약 게시를 취소하고 초안으로 전환할까요? 홈페이지에 공개되지 않습니다.':`${new Date(scheduledAt!).toLocaleString('ko-KR')} (${timezone})에 이 글을 홈페이지에 공개하도록 예약할까요?`;
  if(!window.confirm(detail+(dirty?' 저장하지 않은 변경은 저장되지 않습니다.':'')))return;
  if(pending.current?.hash!==hash)pending.current={hash,mutationId:crypto.randomUUID()};
  const input={...payload,mutationId:pending.current.mutationId} as EditorVisibilityInput;
  const controller=new AbortController(),initiated=++sequence.current;active.current=controller;inFlight.current=true;setBusy(intent);setError(null);
  const current=()=>mounted.current && sequence.current===initiated && !controller.signal.aborted;
  try{await onAction(input,controller.signal);}catch(e){if(current())setError(e instanceof EditorRequestError?ERRORS[e.code]??'처리하지 못했습니다. 현재 입력을 유지했으니 같은 요청으로 다시 시도해 주세요.':'처리하지 못했습니다. 현재 입력을 유지했으니 같은 요청으로 다시 시도해 주세요.');}finally{if(current()){inFlight.current=false;setBusy(null);}}
 }
 const intents=(Object.keys(LABELS) as Intent[]).filter(intent=>allowed(document,intent));if(!intents.length)return null;
 return <section className="weact-visibility-actions" aria-label="공개 상태 관리" aria-busy={busy!==null}>
  {document.status==='future' && document.scheduledAt && <p>예약 게시: <time dateTime={document.scheduledAt}>{scheduledDisplay || '예약 일시 확인 중…'}</time> ({timezone})</p>}
  {intents.includes('schedule') && <div className="weact-visibility-schedule"><label htmlFor="cms-scheduled-at">예약 일시</label><input id="cms-scheduled-at" type="datetime-local" step="60" value={time} disabled={blocked || busy!==null} aria-describedby="cms-scheduled-timezone" onChange={e=>{setTime(e.target.value);setError(null);}}/><p id="cms-scheduled-timezone">시간 기준: {timezone} (브라우저 시간대)</p></div>}
  <div className="weact-visibility-buttons">{intents.map(intent=><button type="button" className="button" key={intent} disabled={blocked || busy!==null} onClick={()=>void change(intent)}>{busy===intent?<><span className="weact-visibility-spinner" aria-hidden="true"/>처리 중…</>:LABELS[intent]}</button>)}</div>
  {error && <p role="alert">{error}</p>}
 </section>;
}
