'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {ANIMAL_STATES} from '@/contracts/domain-animals';
import type {AnimalStateAxis,DomainAnimalHistory} from '@/contracts/domain-animal-history';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const axisLabels={protection:'보호 상태',adoption:'입양 상태',application:'입양 신청 상태',publication:'공개 상태'};
const stateLabels:Record<AnimalStateAxis,Record<string,string>>={protection:{in_care:'보호 중',deceased:'사망'},adoption:{available:'입양 가능',adopted:'입양 완료'},application:{open:'접수 중',under_review:'심사 중',closed:'마감'},publication:{draft:'초안',published:'공개',hidden:'비공개',archived:'보관'}};
const readFailure='상태 변경 이력을 불러오지 못했습니다. 다시 시도해 주세요.';
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));}
function timestamp(value:unknown):value is string{
 if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(value))return false;
 const milliseconds=value.slice(0,23)+'Z',date=new Date(milliseconds);
 return Number.isFinite(date.valueOf()) && date.toISOString()===milliseconds;
}
function reason(value:unknown):value is string{return typeof value==='string' && value.isWellFormed() && [...value].length<=500 && new TextEncoder().encode(value).byteLength<=2000 && /[^ \t\r\n]/.test(value) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);}
function historyValue(value:unknown,id:string,version:number):DomainAnimalHistory{
 if(!exact(value,['id','version','items']) || value.id!==id || value.version!==version || !Array.isArray(value.items) || value.items.length>50)throw new Error();
 let previous:string|null=null;
 for(const row of value.items){
  if(!exact(row,['axis','from','to','reason','occurredAt']) || typeof row.axis!=='string' || !Object.hasOwn(ANIMAL_STATES,row.axis))throw new Error();
  const states=ANIMAL_STATES[row.axis as AnimalStateAxis] as readonly string[];
  if(typeof row.from!=='string' || typeof row.to!=='string' || !states.includes(row.from) || !states.includes(row.to) || row.from===row.to || !reason(row.reason) || !timestamp(row.occurredAt) || (previous!==null && row.occurredAt>previous))throw new Error();
  previous=row.occurredAt;
 }
 return value as DomainAnimalHistory;
}
function message(status:number){return status===401?'로그인이 필요합니다.':status===403?'개체 자료를 열람할 권한이 없습니다.':status===404?'개체 자료를 찾을 수 없습니다.':status===409?'개체 자료가 변경되었습니다. 목록에서 개체 상세를 다시 열어 주세요.':readFailure;}
const HISTORY_RESPONSE_BYTES=512*1024;
async function readHistory(id:string,version:number,signal:AbortSignal,onStatus:(status:number)=>void):Promise<DomainAnimalHistory>{
 const response=await fetch('/api/cms/animals/'+id+'/history?version='+version,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(signal.aborted){void response.body?.cancel().catch(()=>{});throw new Error();}
 onStatus(response.status);
 if(response.status!==200 || response.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json' || !response.body){void response.body?.cancel().catch(()=>{});throw new Error();}
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 const cancel=()=>{void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{}};
 signal.addEventListener('abort',cancel,{once:true});
 try{
  for(;;){if(signal.aborted)throw new Error();const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>HISTORY_RESPONSE_BYTES)throw new Error();chunks.push(value);}
 }finally{signal.removeEventListener('abort',cancel);cancel();}
 if(signal.aborted)throw new Error();
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return historyValue(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),id,version);
}
const localTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
type ReadState={owner:string;loading:boolean;history:DomainAnimalHistory|null;error:string|null;status:number|null};
export function AnimalStateHistory({id,version,onAuthorityDenied}:{id:string;version:number;onAuthorityDenied?:(status:401|403)=>void}){
 const owner=id+':'+version,validOwner=UUID.test(id) && Number.isSafeInteger(version) && version>0;
 const [state,setState]=useState<ReadState>({owner,loading:false,history:null,error:null,status:null});
 const currentOwner=useRef(owner),generation=useRef(0),controller=useRef<AbortController|null>(null),pending=useRef(false),deniedCallback=useRef(onAuthorityDenied);
 currentOwner.current=owner;deniedCallback.current=onAuthorityDenied;
 useLayoutEffect(()=>{controller.current?.abort();generation.current++;pending.current=false;setState({owner,loading:false,history:null,error:null,status:null});return()=>{controller.current?.abort();generation.current++;pending.current=false;};},[owner]);
 const visible=state.owner===owner?state:{owner,loading:false,history:null,error:null,status:null};
 async function load(){
  if(!validOwner || pending.current)return;
  const requestOwner=owner,requestGeneration=++generation.current,requestController=new AbortController();
  controller.current?.abort();controller.current=requestController;pending.current=true;setState({owner,loading:true,history:null,error:null,status:null});
  let responseStatus=503;
  const current=()=>currentOwner.current===requestOwner && generation.current===requestGeneration;
  const active=()=>!requestController.signal.aborted && current();
  let timedOut=false,rejectAbort!:(error:Error)=>void;
  const aborted=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});
  const onAbort=()=>rejectAbort(new Error());requestController.signal.addEventListener('abort',onAbort,{once:true});
  const timer=setTimeout(()=>{timedOut=true;requestController.abort();},15000);
  try{
   const history=await Promise.race([readHistory(id,version,requestController.signal,status=>{responseStatus=status;}),aborted]);
   if(active())setState({owner:requestOwner,loading:false,history,error:null,status:null});
  }catch{
   if(current() && (timedOut || !requestController.signal.aborted)){
    const status=timedOut || responseStatus===200?503:responseStatus;
    setState({owner:requestOwner,loading:false,history:null,error:message(status),status});
    if(status===401 || status===403)deniedCallback.current?.(status);
   }
  }finally{clearTimeout(timer);requestController.signal.removeEventListener('abort',onAbort);if(current())pending.current=false;}
 }
 const canReload=visible.status!==401 && visible.status!==403 && visible.status!==409;
 return <section className="animal-workspace__history" aria-label="상태 변경 이력"><h3>상태 변경 이력</h3><p className="animal-workspace__help">최근 상태 변경 이력을 최대 50건까지 확인합니다. 시간은 한국 표준시(KST, UTC+09:00)로 표시합니다.</p>
  {canReload && <button type="button" className="button" disabled={!validOwner || visible.loading} onClick={()=>void load()}>{visible.error?'다시 불러오기':visible.history?'이력 다시 불러오기':'이력 불러오기'}</button>}
  {visible.loading && <p role="status" aria-label="상태 변경 이력 상태">상태 변경 이력을 불러오는 중…</p>}
  {visible.error && <p role="alert">{visible.error}</p>}
  {visible.history && (visible.history.items.length===0?<p role="status">상태 변경 이력이 없습니다.</p>:<ol className="animal-workspace__history-list">{visible.history.items.map((item,index)=><li key={index} data-history-axis={item.axis}><div className="animal-workspace__history-heading"><strong>{axisLabels[item.axis]}</strong><time dateTime={item.occurredAt}>{localTime.format(new Date(item.occurredAt))}</time></div><p className="animal-workspace__history-transition">{stateLabels[item.axis][item.from]} → {stateLabels[item.axis][item.to]}</p><p className="animal-workspace__history-reason">{item.reason || '변경 사유가 등록되지 않았습니다.'}</p></li>)}</ol>)}
 </section>;
}
