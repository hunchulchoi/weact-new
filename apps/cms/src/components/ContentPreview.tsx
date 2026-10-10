'use client';
import {createElement,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import {ContentPreviewPhoto} from './ContentPreviewPhoto';
import {requestContentPreviewPhoto} from '@/lib/content-preview-photo-client';
import type {CmsPreviewMediaInput} from '@/contracts/cms-preview-media';
import {CMS_PREVIEW_MAX_HTML_BYTES as HTML_MAX,CMS_PREVIEW_MAX_JSON_BYTES as JSON_MAX,type CmsPreviewInput,type CmsPreviewResult,type CmsPreviewPhoto} from '@/contracts/cms-preview';
import {EditorRequestError} from '@/lib/editor/request-error';
import './content-preview.css';
export type PreviewRequest=CmsPreviewInput&{id:string};
type Props={owner:Pick<PreviewRequest,'id'|'resource'|'version'>;scopeToken:unknown;snapshot:()=>PreviewRequest;onRequest:(input:PreviewRequest,signal:AbortSignal)=>Promise<CmsPreviewResult>;disabled?:boolean;canRequest?:()=>boolean;onBusyChange?:(busy:boolean)=>void;onAuthorityDenied?:(status:401|403)=>void};
const TAGS=['p','h2','h3','strong','b','em','i','u','s','a','br','ul','ol','li','blockquote','hr','table','tbody','tr','td','th','figure','figcaption','span','aside'];
const FAILURE='미리보기를 불러오지 못했습니다. 입력은 유지되며 다시 시도할 수 있습니다.';
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
type TreeNode=DefaultTreeAdapterMap['node'];
const unavailable=()=>new EditorRequestError('SOURCE_UNAVAILABLE');
function photoValues(value:unknown):CmsPreviewPhoto[]{
 if(!Array.isArray(value)||value.length<1||value.length>1000)throw unavailable();
 return value.map((raw,index)=>{
  if(!exact(raw,['attachment','uuid','assetVersion','sha','index','alt'])||raw.index!==index
   ||typeof raw.attachment!=='number'||!Number.isSafeInteger(raw.attachment)||raw.attachment<1
   ||typeof raw.assetVersion!=='number'||!Number.isSafeInteger(raw.assetVersion)||raw.assetVersion<1
   ||typeof raw.uuid!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(raw.uuid)
   ||typeof raw.sha!=='string'||!/^[a-f0-9]{64}$/.test(raw.sha)||typeof raw.alt!=='string'||!raw.alt.isWellFormed()||raw.alt.length>2000
   ||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(raw.alt)||/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(raw.alt))throw unavailable();
  return {attachment:raw.attachment,uuid:raw.uuid,assetVersion:raw.assetVersion,sha:raw.sha,index,alt:raw.alt};
 });
}
/** Keep a real validated tree: figure/table boundaries are never split around a marker. */
function previewTree(html:string,photos:CmsPreviewPhoto[]){
 let malformed=false,next=0;const tree=parseFragment(html,{sourceCodeLocationInfo:true,onParseError:()=>{malformed=true;}});
 const visit=(node:TreeNode,parent:string|null,depth:number)=>{
  if(depth>128)throw unavailable();
  if('tagName'in node){
   if(node.namespaceURI!=='http://www.w3.org/1999/xhtml'||node.attrs.some(attr=>attr.namespace!==undefined||attr.prefix!==undefined)||!TAGS.includes(node.tagName)||!node.sourceCodeLocation?.startTag||!['br','hr'].includes(node.tagName)&&!node.sourceCodeLocation.endTag)throw unavailable();
   const marker=node.attrs.find(attr=>attr.name==='data-weact-preview-photo');
   if(marker){
    if(node.tagName!=='span'||parent!=='figure'||node.attrs.length!==1||marker.value!==String(next)||!photos[next]
     ||node.childNodes.length!==1||node.childNodes[0]?.nodeName!=='#text'||!('value'in node.childNodes[0])||node.childNodes[0].value!=='사진 미리보기')throw unavailable();next++;
   }else if(node.attrs.some(attr=>!['td','th'].includes(node.tagName)||!['colspan','rowspan'].includes(attr.name)||!/^(?:[1-9]|1[0-9]|20)$/.test(attr.value)))throw unavailable();
   node.childNodes.forEach(child=>visit(child,node.tagName,depth+1));
  }else if(node.nodeName==='#document-fragment'&&'childNodes'in node)node.childNodes.forEach(child=>visit(child,null,depth+1));
  else if(node.nodeName!=='#text')throw unavailable();
 };
 visit(tree,null,0);if(malformed||next!==photos.length)throw unavailable();return tree;
}
function cleanPreview(value:unknown,input:PreviewRequest):CmsPreviewResult{
 const withPhotos=!!value&&typeof value==='object'&&Object.hasOwn(value,'photos');
 if(!exact(value,withPhotos?['id','resource','version','title','html','photos']:['id','resource','version','title','html'])||value.id!==input.id||value.resource!==input.resource||value.version!==input.version||value.title!==input.title||typeof value.html!=='string'||!value.html.isWellFormed()||new TextEncoder().encode(value.html).length>HTML_MAX)throw unavailable();
 const photos=withPhotos?photoValues(value.photos):[];previewTree(value.html,photos);
 return {id:input.id,resource:input.resource,version:input.version,title:input.title,html:value.html,...(photos.length?{photos}:{})};
}
type PhotoGate={acquire:(signal:AbortSignal)=>Promise<()=>void>;dispose:()=>void};
function photoGate():PhotoGate{
 type Job={signal:AbortSignal;resolve:(release:()=>void)=>void;reject:()=>void;abort:()=>void};
 let active=0,closed=false;const waiting:Job[]=[];
 const pump=()=>{while(!closed&&active<2&&waiting.length){const job=waiting.shift()!;job.signal.removeEventListener('abort',job.abort);if(job.signal.aborted){job.reject();continue;}active++;let released=false;job.resolve(()=>{if(released)return;released=true;active--;pump();});}};
 return {acquire:signal=>new Promise((resolve,reject)=>{
  if(closed||signal.aborted){reject(unavailable());return;}
  const job:Job={signal,resolve,reject:()=>reject(unavailable()),abort:()=>{const i=waiting.indexOf(job);if(i>=0){waiting.splice(i,1);job.reject();}}};
  waiting.push(job);signal.addEventListener('abort',job.abort,{once:true});pump();
 }),dispose:()=>{closed=true;for(const job of waiting.splice(0)){job.signal.removeEventListener('abort',job.abort);job.reject();}}};
}
function QueuedPhoto({identity,alt,gate,scope,onDenied}:{identity:CmsPreviewMediaInput;alt:string;gate:PhotoGate;scope:unknown;onDenied:(status:401|403)=>void}){
 const [permit,setPermit]=useState<{gate:PhotoGate;release:()=>void;claimed:boolean}|null>(null);
 useLayoutEffect(()=>{
  let live=true,release:(()=>void)|undefined;const controller=new AbortController();
  void gate.acquire(controller.signal).then(granted=>{release=granted;if(!live){granted();return;}setPermit({gate,release:granted,claimed:false});},()=>{});
  return()=>{live=false;controller.abort();release?.();};
 },[gate]);
 return permit?.gate===gate?<ContentPreviewPhoto identity={identity} scopeToken={scope} alt={alt} onRead={async(input,signal)=>{let release:()=>void;if(!permit.claimed){permit.claimed=true;release=permit.release;}else release=await gate.acquire(signal);try{return await requestContentPreviewPhoto(input,signal);}catch(error){const code=error instanceof EditorRequestError?error.code:null;if(code==='AUTH_REQUIRED'||code==='FORBIDDEN')onDenied(code==='AUTH_REQUIRED'?401:403);throw error;}finally{release();}}} onAuthorityDenied={onDenied}/>:<p role="status">사진 미리보기 대기 중…</p>;
}
function PreviewBody({result,scope,onDenied}:{result:CmsPreviewResult;scope:unknown;onDenied:(status:401|403)=>void}){
 const [gate,setGate]=useState<PhotoGate|null>(null);useLayoutEffect(()=>{const fresh=photoGate();setGate(fresh);return()=>fresh.dispose();},[]);
 const deny=(status:401|403)=>{gate?.dispose();onDenied(status);};
 const photos=result.photos??[],tree=previewTree(result.html,photos);let tables=0;
 const render=(node:TreeNode,path:string):ReactNode=>{
  if(node.nodeName==='#text'&&'value'in node)return node.value;
  if(!('tagName'in node))return null;
  const marker=node.attrs.find(attr=>attr.name==='data-weact-preview-photo');
  if(marker){const photo=photos[Number(marker.value)]!;if(!gate)return <p key={path} role="status">사진 미리보기 대기 중…</p>;return <QueuedPhoto key={path} identity={{resource:result.resource,id:result.id,documentVersion:result.version,attachment:photo.attachment,uuid:photo.uuid,assetVersion:photo.assetVersion,sha:photo.sha}} alt={photo.alt} gate={gate} scope={scope} onDenied={deny}/>;}
  const tableLabel=node.tagName==='table'?'본문 표 '+ ++tables:null;
  const attrs:Record<string,string|number>={key:path};for(const attr of node.attrs)attrs[attr.name==='colspan'?'colSpan':'rowSpan']=Number(attr.value);
  const children=node.childNodes.map((child,i)=>render(child,path+'.'+i));
  if(tableLabel){
   // The reviewed table's first row covers its full grid, including colspan cells.
   const rows=node.childNodes.flatMap(child=>'tagName'in child&&child.tagName==='tbody'?child.childNodes:[child]);
   const first=rows.find(child=>'tagName'in child&&child.tagName==='tr');
   const columns=first&&'childNodes'in first?first.childNodes.reduce((count,cell)=>count+('tagName'in cell&&['th','td'].includes(cell.tagName)?Number(cell.attrs.find(attr=>attr.name==='colspan')?.value??1):0),0):1;
   return <div key={path} className="cms-content-preview__table-scroll" role="region" aria-label={tableLabel} tabIndex={0}>{createElement('table',{...attrs,'aria-label':tableLabel,style:{minWidth:Math.min(20,Math.max(1,columns))*72}},...children)}</div>;
  }
  return createElement(node.tagName,attrs,...children);
 };
 return <div>{tree.childNodes.map((node,i)=>render(node,String(i)))}</div>;
}

function cancelBody(body:ReadableStream<Uint8Array>|null|undefined){if(body)try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{/* Cleanup does not replace the response. */}}
function cancelReader(reader:ReadableStreamDefaultReader<Uint8Array>){try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{/* Never await untrusted cleanup. */}}
function rawJson(raw:string):unknown{
 const value:unknown=JSON.parse(raw),objects:Set<string>[]=[];
 for(let i=0;i<raw.length;i++){
  if(/[0-9-]/.test(raw[i]??'')){const start=i;while(i+1<raw.length&&/[0-9.eE+\-]/.test(raw[i+1]!))i++;if(!/^(?:0|[1-9][0-9]*)$/.test(raw.slice(start,i+1)))throw unavailable();continue;}
  if(raw[i]==='{'){objects.push(new Set());continue;}if(raw[i]==='}'){objects.pop();continue;}
  if(raw[i]==='"'){const start=i++;for(;i<raw.length;i++){if(raw[i]==='\\'){i++;continue;}if(raw[i]==='"')break;}let next=i+1;while(/[\t\r\n ]/.test(raw[next]??'')&&next<raw.length)next++;if(raw[next]===':'){const key=JSON.parse(raw.slice(start,i+1)) as string,keys=objects.at(-1);if(!keys||keys.has(key))throw new Error();keys.add(key);}}
 }
 return value;
}
/** Same-origin, credential-free browser transport; the BFF validates current read authority. */
export async function requestContentPreview(input:PreviewRequest,signal:AbortSignal):Promise<CmsPreviewResult>{
 if(!/^wp:[1-9][0-9]*$/.test(input.id)||!Number.isSafeInteger(Number(input.id.slice(3))))throw new EditorRequestError('INVALID_REQUEST');
 let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 const cancel=()=>{if(reader)cancelReader(reader);};
 try{
  response=await fetch('/api/cms/content/'+encodeURIComponent(input.id)+'/preview',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({resource:input.resource,version:input.version,title:input.title,html:input.html})});
  if(signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
  if(response.status!==200)throw new EditorRequestError(({400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'UNSUPPORTED_CONTENT'} as Record<number,string>)[response.status]??'SOURCE_UNAVAILABLE');
  if(response.redirected||response.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json')throw new EditorRequestError('SOURCE_UNAVAILABLE');
  const length=response.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>JSON_MAX))throw new Error();
  reader=response.body?.getReader();if(!reader)throw new Error();signal.addEventListener('abort',cancel,{once:true});const chunks:Uint8Array[]=[];let size=0;
  for(;;){if(signal.aborted)throw new Error();const part=await reader.read();if(signal.aborted)throw new Error();if(part.done)break;if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')throw new Error();size+=part.value.byteLength;if(size>JSON_MAX||(length!==null&&size>Number(length)))throw new Error();chunks.push(part.value);}
  if(length!==null&&size!==Number(length))throw new Error();const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return cleanPreview(rawJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),input);
 }finally{signal.removeEventListener('abort',cancel);if(reader){cancelReader(reader);try{reader.releaseLock();}catch{/* An ignored abort may leave a pending read. */}}else cancelBody(response?.body);}
}
/** Re-read live focus targets: loading, retry and table results change while the dialog is open. */
function previewFocusTargets(modal:HTMLDialogElement):HTMLElement[]{
 return [...modal.querySelectorAll<HTMLElement>('button:not(:disabled),[tabindex]')].filter(target=>{
  if(target.tabIndex<0 || !target.isConnected)return false;
  for(let node:HTMLElement|null=target;node;node=node.parentElement){
   if(node.hidden || node.hasAttribute('inert') || node.getAttribute('aria-hidden')==='true' || node.getAttribute('aria-disabled')==='true')return false;
   const style=getComputedStyle(node);if(style.display==='none' || style.visibility==='hidden' || style.visibility==='collapse')return false;
   if(node===modal)return true;
  }
  return false;
 });
}
function message(error:unknown){const code=error instanceof EditorRequestError?error.code:null;return code==='AUTH_REQUIRED'?'로그인이 필요합니다.':code==='FORBIDDEN'?'이 글을 열람할 권한이 없습니다.':code==='CONFLICT'?'글이 변경되었습니다. 입력은 유지되니 최신 글을 확인한 뒤 다시 미리보기를 열어 주세요.':code==='UNSUPPORTED_CONTENT'?'미리보기에서 사용할 수 없는 본문이나 사진이 있습니다. 입력은 유지됩니다.':FAILURE;}
export function ContentPreview(props:Props){
 const heading=useId(),button=useRef<HTMLButtonElement|null>(null),dialog=useRef<HTMLDialogElement|null>(null);
 const key=props.owner.resource+':'+props.owner.id+':'+props.owner.version;
 const current=useRef({key,scope:props.scopeToken});current.current={key,scope:props.scopeToken};const callbacks=useRef(props);callbacks.current=props;
 const sequence=useRef(0),active=useRef<AbortController|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),busy=useRef(false);
 const [state,setState]=useState<{key:string;scope:unknown;open:boolean;loading:boolean;result:CmsPreviewResult|null;error:string|null}>({key,scope:props.scopeToken,open:false,loading:false,result:null,error:null});
 const visible=state.key===key&&state.scope===props.scopeToken?state:null,visibleSequence=sequence.current;
 const clearTimer=()=>{if(timer.current!==null)clearTimeout(timer.current);timer.current=null;};
 const cancel=()=>{sequence.current++;active.current?.abort();active.current=null;clearTimer();if(busy.current){busy.current=false;callbacks.current.onBusyChange?.(false);}};
 useLayoutEffect(()=>{cancel();setState({key,scope:props.scopeToken,open:false,loading:false,result:null,error:null});return()=>cancel();},[key,props.scopeToken]);
 useLayoutEffect(()=>{if(!visible?.open)return;const modal=dialog.current;if(!modal)return;try{if(typeof modal.showModal==='function')modal.showModal();else modal.setAttribute('open','');}catch{modal.setAttribute('open','');}modal.querySelector<HTMLButtonElement>('button')?.focus();},[visible?.open]);
 const close=()=>{cancel();setState({key,scope:props.scopeToken,open:false,loading:false,result:null,error:null});if(button.current?.isConnected)button.current.focus();};
 async function load(){
  if(props.disabled||busy.current||props.canRequest?.()===false||button.current?.closest('[inert]'))return;
  const snapshot=props.snapshot();if(snapshot.id!==props.owner.id||snapshot.resource!==props.owner.resource||snapshot.version!==props.owner.version)return;
  cancel();const controller=new AbortController(),initiated=++sequence.current,scope=props.scopeToken;active.current=controller;busy.current=true;props.onBusyChange?.(true);setState({key,scope,open:true,loading:true,result:null,error:null});
  const valid=()=>!controller.signal.aborted&&initiated===sequence.current&&current.current.key===key&&current.current.scope===scope;
  let reject!:(error:Error)=>void;const aborted=new Promise<never>((_resolve,fail)=>{reject=fail;});const abort=()=>reject(new EditorRequestError('SOURCE_UNAVAILABLE'));controller.signal.addEventListener('abort',abort,{once:true});
  timer.current=setTimeout(()=>{if(valid()){setState({key,scope,open:true,loading:false,result:null,error:FAILURE});controller.abort();}},15000);
  try{const result=cleanPreview(await Promise.race([props.onRequest(snapshot,controller.signal),aborted]),snapshot);if(valid())setState({key,scope,open:true,loading:false,result,error:null});}
  catch(error){if(valid()){setState({key,scope,open:true,loading:false,result:null,error:message(error)});if(error instanceof EditorRequestError&&(error.code==='AUTH_REQUIRED'||error.code==='FORBIDDEN'))callbacks.current.onAuthorityDenied?.(error.code==='AUTH_REQUIRED'?401:403);}}
  finally{controller.signal.removeEventListener('abort',abort);if(initiated===sequence.current){clearTimer();active.current=null;busy.current=false;callbacks.current.onBusyChange?.(false);}}
 }
 return <><button ref={button} type="button" className="be-secondary" disabled={props.disabled||!!visible?.loading} onClick={()=>void load()}>{visible?.loading?'불러오는 중…':'미리보기'}</button>{visible?.open&&<dialog ref={dialog} className="cms-content-preview" role="dialog" aria-modal="true" aria-labelledby={heading} onCancel={event=>{event.preventDefault();close();}} onClose={close} onKeyDown={event=>{if(event.nativeEvent.isComposing)return;if(event.key==='Escape'){event.preventDefault();close();}if(event.key==='Tab'){const targets=dialog.current?previewFocusTargets(dialog.current):[];if(!targets.length)return;const first=targets[0]!,last=targets[targets.length-1]!;if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}}}><header><h2 id={heading}>본문 미리보기</h2><button type="button" className="button" onClick={close} aria-label="미리보기 닫기">닫기</button></header><p className="cms-content-preview__note">미리보기는 저장·게시하지 않습니다. 저장된 사진만 권한을 확인해 표시하며, 링크는 이동할 수 없습니다.</p>{visible.loading&&<p className="cms-content-preview__loading" role="status" aria-live="polite"><span className="cms-content-preview__spinner" aria-hidden="true"/>미리보기를 불러오는 중…</p>}{visible.error&&<div><p role="alert">{visible.error}</p><button type="button" className="button" disabled={props.disabled||busy.current} onClick={()=>void load()}>미리보기 다시 조회</button></div>}{visible.result&&<article className="cms-content-preview__body"><h1>{visible.result.title}</h1><PreviewBody key={sequence.current} result={visible.result} scope={props.scopeToken} onDenied={status=>{if(sequence.current!==visibleSequence||current.current.key!==key||current.current.scope!==props.scopeToken)return;cancel();setState({key,scope:props.scopeToken,open:true,loading:false,result:null,error:message(new EditorRequestError(status===401?'AUTH_REQUIRED':'FORBIDDEN'))});callbacks.current.onAuthorityDenied?.(status);}}/></article>}</dialog>}</>;
}
