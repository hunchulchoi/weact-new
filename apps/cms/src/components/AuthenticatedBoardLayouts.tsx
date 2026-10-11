'use client';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {BoardLayoutWorkspace} from '@/components/BoardLayoutWorkspace';
import {boardLayoutsValue,boardLayoutSaveInput,type BoardLayoutsPage,type BoardLayoutSaveInput} from '@/contracts/board-layouts';
import {EditorRequestError} from '@/lib/editor/request-error';

const LIMIT=65536;
function unavailable():never{throw new EditorRequestError('SOURCE_UNAVAILABLE');}
function decode(value:unknown){try{return boardLayoutsValue(value);}catch{return null;}}
function fingerprint(value:unknown){const page=decode(value);return page?JSON.stringify(page):null;}
function cancel(body:ReadableStream<Uint8Array>|null,seen:WeakSet<object>){if(!body||seen.has(body))return;seen.add(body);try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{}}
/** One bounded browser request. No private source origin, cookie or nonce is accepted. */
async function request(path:'/api/cms/board-layouts'|'/api/cms/board-layouts/save',input:BoardLayoutSaveInput|undefined,signal:AbortSignal):Promise<BoardLayoutsPage>{
 const controller=new AbortController(),seen=new WeakSet<object>();
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,response:Response|undefined,closed=false;
 let rejectAbort!:(error:EditorRequestError)=>void;
 const interrupted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 void interrupted.catch(()=>{});
 const abort=()=>{controller.abort();rejectAbort(new EditorRequestError('SOURCE_UNAVAILABLE'));};
 signal.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,5000);
 if(signal.aborted)abort();
 try{
  if(controller.signal.aborted)unavailable();
  const fetching=Promise.resolve(fetch(path,{method:input?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',...(input?{headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{}),signal:controller.signal}));
  // An ignored abort can resolve after this caller has already finished. Never acquire its reader.
  void fetching.then(value=>{if(closed||controller.signal.aborted)cancel(value.body,seen);},()=>{});
  response=await Promise.race([fetching,interrupted]);
  if(controller.signal.aborted)unavailable();
  if(response.redirected)unavailable();
  if(response.status!==200){
   const code=response.status===401?'AUTH_REQUIRED':response.status===403?'FORBIDDEN':response.status===409?'CONFLICT':response.status===400?'INVALID_REQUEST':response.status===422?'VALIDATION_FAILED':'SOURCE_UNAVAILABLE';
   throw new EditorRequestError(code);
  }
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??''))unavailable();
  const encoding=response.headers.get('Content-Encoding');if(encoding!==null&&encoding!=='identity')unavailable();
  const length=response.headers.get('Content-Length');if(length!==null&&(!/^(0|[1-9][0-9]*)$/.test(length)||Number(length)>LIMIT))unavailable();
  if(!response.body)unavailable();reader=response.body.getReader();
  const chunks:Uint8Array[]=[];let size=0;
  while(true){
   const part=await Promise.race([reader.read(),interrupted]);if(controller.signal.aborted)unavailable();
   if(part.done)break;if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')unavailable();
   size+=part.value.byteLength;if(size>LIMIT)unavailable();chunks.push(part.value.slice());
  }
  if(size===0||length!==null&&Number(length)!==size)unavailable();
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)unavailable();
  const value=boardLayoutsValue(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  if(controller.signal.aborted)unavailable();return value;
 }catch(error){if(error instanceof EditorRequestError)throw error;return unavailable();}
 finally{
  closed=true;clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();
  if(reader){if(response?.body)seen.add(response.body);try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
  else if(response)cancel(response.body,seen);
 }
}

export function AuthenticatedBoardLayouts({initialPage}:{initialPage:BoardLayoutsPage}){
 const stamp=fingerprint(initialPage),source=useRef({initialPage,stamp});source.current={initialPage,stamp};
 const [page,setPage]=useState(()=>decode(initialPage)),current=useRef(page),epoch=useRef(0),alive=useRef(false),active=useRef(new Set<AbortController>()),busy=useRef(false);
 useLayoutEffect(()=>{alive.current=true;epoch.current++;for(const c of active.current)c.abort();active.current.clear();busy.current=false;current.current=decode(initialPage);setPage(current.current);return()=>{alive.current=false;epoch.current++;for(const c of active.current)c.abort();active.current.clear();busy.current=false;};},[initialPage,stamp]);
 const call=useCallback(async(input:BoardLayoutSaveInput|undefined,external:AbortSignal)=>{
  const expected=epoch.current,before=current.current;
  const valid=()=>alive.current&&epoch.current===expected&&source.current.initialPage===initialPage&&stamp!==null&&fingerprint(source.current.initialPage)===stamp&&!external.aborted;
  if(!valid()||!before||busy.current)unavailable();
  if(input&&(!before.writesEnabled||input.version!==before.version||!before.tabs.find(t=>t.resource===input.resource)?.canEdit))throw new EditorRequestError('FORBIDDEN');
  const controller=new AbortController(),abort=()=>controller.abort();external.addEventListener('abort',abort,{once:true});active.current.add(controller);busy.current=true;
  try{
   const result=await request(input?'/api/cms/board-layouts/save':'/api/cms/board-layouts',input,controller.signal);
   if(!valid()||controller.signal.aborted)unavailable();
   if(result.actor.id!==before.actor.id||result.actor.label!==before.actor.label)throw new EditorRequestError('CONFLICT');
   if(input&&(result.version===before.version||result.tabs.some((tab,i)=>tab.label!==before.tabs[i].label||tab.layout!==(tab.resource===input.resource?input.layout:before.tabs[i].layout))))throw new EditorRequestError('CONFLICT');
   current.current=result;return result;
  }catch(error){
   if(valid()&&error instanceof EditorRequestError&&['AUTH_REQUIRED','FORBIDDEN'].includes(error.code)){
    epoch.current++;current.current=null;setPage(null);for(const c of active.current)c.abort();
   }
   throw error instanceof EditorRequestError?error:new EditorRequestError('SOURCE_UNAVAILABLE');
  }finally{external.removeEventListener('abort',abort);active.current.delete(controller);if(epoch.current===expected)busy.current=false;}
 },[initialPage,stamp]);
 const onSave=useCallback((input:BoardLayoutSaveInput,signal:AbortSignal)=>call(boardLayoutSaveInput(input),signal),[call]);
 const onReload=useCallback((signal:AbortSignal)=>call(undefined,signal),[call]);
 if(!page)return <section aria-label="게시판 표시형 설정"><p role="status">현재 설정을 확인할 수 없습니다. 로그인과 권한을 다시 확인해 주세요.</p><a href="/admin/board-layouts">로그인과 권한 다시 확인</a></section>;
 return <BoardLayoutWorkspace initialPage={page} scopeToken={`${page.actor.id}:${page.version}`} onSave={page.writesEnabled&&page.tabs.some(t=>t.canEdit)?onSave:undefined} onReload={onReload}/>;
}
