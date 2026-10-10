'use client';
import {createContext,useContext,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {readAnimalPhotoBytes,AnimalPhotoReadError} from './AnimalPhotos';
import {ANIMAL_THUMBNAIL_MAX_RESPONSE_BYTES,type DomainAnimalThumbnailOwner as Owner,type DomainAnimalThumbnailItem as Row} from '@/contracts/domain-animal-thumbnails';
import './animal-grid-photos.css';

type Thumbnail=NonNullable<Row['thumbnail']>;
type Cell={version:number;thumbnail:Thumbnail|null;url:string|null;loading:boolean;error:boolean};
type State={key:string;generation:number;loading:boolean;rows:Record<string,Cell>;status:number|null};
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_IMAGE=20*1024*1024,MAX_JSON=ANIMAL_THUMBNAIL_MAX_RESPONSE_BYTES;
const ERROR='목록 사진을 불러오지 못했습니다. 다시 시도해 주세요.';
const Context=createContext<{state:State;fail:(id:string)=>void}|null>(null);
function exact(v:unknown,keys:string[]):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(key=>Object.hasOwn(v,key));}
function positive(v:unknown,max=Number.MAX_SAFE_INTEGER):v is number{return Number.isSafeInteger(v)&&(v as number)>0&&(v as number)<=max;}
function validOwners(owners:Owner[]):boolean{return Array.isArray(owners)&&owners.length<=24&&new Set(owners.map(row=>row?.id)).size===owners.length&&owners.every(row=>exact(row,['id','version'])&&typeof row.id==='string'&&UUID.test(row.id)&&positive(row.version));}
function batch(value:unknown,owners:Owner[]):Row[]{
 if(!exact(value,['items'])||!Array.isArray(value.items)||value.items.length!==owners.length)throw new Error(ERROR);
 return value.items.map((row,index)=>{
  if(!exact(row,['id','version','thumbnail'])||row.id!==owners[index]!.id||row.version!==owners[index]!.version)throw new Error(ERROR);
  const photo=row.thumbnail;
  if(photo!==null){
   if(!exact(photo,['assetId','assetVersion','alt','manifest'])||typeof photo.assetId!=='string'||!UUID.test(photo.assetId)||!positive(photo.assetVersion))throw new Error(ERROR);
   if(photo.alt!==null&&(typeof photo.alt!=='string'||!photo.alt.isWellFormed()||[...photo.alt].length>500||new TextEncoder().encode(photo.alt).length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.alt)))throw new Error(ERROR);
   const manifest=photo.manifest;
   if(!exact(manifest,['sha','width','height','byteSize'])||typeof manifest.sha!=='string'||!/^[0-9a-f]{64}$/.test(manifest.sha)||!positive(manifest.width,320)||manifest.height!==manifest.width||!positive(manifest.byteSize,MAX_IMAGE)||manifest.byteSize<12)throw new Error(ERROR);
  }
  return row as Row;
 });
}
class BatchError extends Error {constructor(readonly status:number){super(ERROR);}}
function cancelReader(reader:ReadableStreamDefaultReader<Uint8Array>){try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{/* Do not let cleanup replace the response result. */}}
function cancelBody(body:ReadableStream<Uint8Array>|null|undefined){if(body)try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{/* No cleanup wait or secondary error. */}}
/** JSON.parse establishes grammar; scan its raw tokens for ambiguous decoded keys/numbers. */
function strictJson(raw:string):unknown{
 const value:unknown=JSON.parse(raw),objects:Set<string>[]=[];
 for(let i=0;i<raw.length;i++){
  if(raw[i]==='{'){objects.push(new Set());continue;}if(raw[i]==='}'){objects.pop();continue;}
  if(raw[i]==='"'){
   const start=i++;for(;i<raw.length;i++){if(raw[i]==='\\'){i++;continue;}if(raw[i]==='"')break;}
   let next=i+1;while(next<raw.length&&/[\t\r\n ]/.test(raw[next]!))next++;
   if(raw[next]===':'){const property=JSON.parse(raw.slice(start,i+1)) as string,keys=objects.at(-1);if(!keys||keys.has(property))throw new BatchError(503);keys.add(property);}
  }else if(/[-0-9]/.test(raw[i]!)){
   const start=i;while(i+1<raw.length&&!/[\t\r\n ,}\]]/.test(raw[i+1]!))i++;
   if(!/^(?:0|[1-9][0-9]*)$/.test(raw.slice(start,i+1)))throw new BatchError(503);
  }
 }
 return value;
}
async function metadata(owners:Owner[],signal:AbortSignal):Promise<Row[]>{
 let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 const cancel=()=>{if(reader)cancelReader(reader);};
 try{
  response=await fetch('/api/cms/animals/thumbnails?'+new URLSearchParams({owners:JSON.stringify(owners)}),{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{Accept:'application/json'}});
  if(signal.aborted)throw new BatchError(503);if(response.status!==200)throw new BatchError(response.status);
  if(response.redirected||response.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json'||!response.body)throw new BatchError(503);
  const length=response.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_JSON))throw new BatchError(503);
  reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  signal.addEventListener('abort',cancel,{once:true});
  for(;;){if(signal.aborted)throw new BatchError(503);const next=await reader.read();if(signal.aborted)throw new BatchError(503);if(next.done)break;if(!ArrayBuffer.isView(next.value)||Object.prototype.toString.call(next.value)!=='[object Uint8Array]')throw new BatchError(503);size+=next.value.byteLength;if(size>MAX_JSON||(length!==null&&size>Number(length)))throw new BatchError(503);chunks.push(next.value);}
  if(length!==null&&size!==Number(length))throw new BatchError(503);
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return batch(strictJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),owners);
 }finally{
  signal.removeEventListener('abort',cancel);
  if(reader){cancelReader(reader);try{reader.releaseLock();}catch{/* A stalled reader may still hold its lock. */}}
  else cancelBody(response?.body);
 }
}
function binaryPath(row:Row){const photo=row.thumbnail!;return '/api/cms/animals/'+row.id+'/photos/'+photo.assetId+'?'+new URLSearchParams({version:String(row.version),assetVersion:String(photo.assetVersion),variant:'card_320',sha:photo.manifest.sha});}
function safeRevoke(url:string){try{URL.revokeObjectURL(url);}catch{/* Cleanup never supplies a replacement image. */}}
function statusMessage(status:number){return status===401?'로그인이 필요합니다.':status===403?'개체 자료를 열람할 권한이 없습니다.':status===409?'개체 자료가 변경되었습니다. 목록을 다시 조회해 주세요.':ERROR;}

/** One metadata request per ordered, current-page owner set; no private browser cache. */
export function AnimalGridPhotos({owners,scopeKey,children,onAuthorityDenied}:{owners:Owner[];scopeKey:string;children:ReactNode;onAuthorityDenied?:(status:401|403)=>void}){
 const ownerKey=JSON.stringify(owners.map(({id,version})=>({id,version}))),key=scopeKey+':'+ownerKey;
 const [state,setState]=useState<State>({key,generation:0,loading:true,rows:{},status:null}),[retry,setRetry]=useState(0);
 const generation=useRef(0),current=useRef(key),callback=useRef(onAuthorityDenied),release=useRef<()=>void>(()=>{}),fail=useRef<(id:string)=>void>(()=>{});current.current=key;callback.current=onAuthorityDenied;
 useLayoutEffect(()=>{
  const controller=new AbortController(),epoch=++generation.current,urls=new Map<string,string>();let terminal=false;
  const active=()=>!controller.signal.aborted&&generation.current===epoch&&current.current===key;
  const revokeAll=()=>{for(const url of urls.values())safeRevoke(url);urls.clear();};release.current=revokeAll;
  const stop=(status:number)=>{
   if(!active())return;terminal=true;controller.abort();revokeAll();setState({key,generation:epoch,loading:false,rows:{},status});if(status===401||status===403)callback.current?.(status);
  };
  fail.current=id=>{if(!active())return;const url=urls.get(id);if(url){safeRevoke(url);urls.delete(id);}setState(old=>old.key===key&&old.generation===epoch?{...old,rows:{...old.rows,[id]:{...old.rows[id]!,url:null,loading:false,error:true}}}:old);};
  setState({key,generation:epoch,loading:owners.length>0,rows:{},status:null});
  let timer:ReturnType<typeof setTimeout>|undefined;
  if(!validOwners(owners)){setState({key,generation:epoch,loading:false,rows:{},status:503});}
  else if(owners.length){
   let rejectAbort!:(error:BatchError)=>void;const aborted=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});const onAbort=()=>rejectAbort(new BatchError(503));controller.signal.addEventListener('abort',onAbort,{once:true});
   timer=setTimeout(()=>{if(active()){stop(503);}},45000);
   void Promise.race([metadata(owners,controller.signal),aborted]).then(async rows=>{
    if(!active())return;const initial=Object.fromEntries(rows.map(row=>[row.id,{version:row.version,thumbnail:row.thumbnail,url:null,loading:row.thumbnail!==null,error:false}]));setState({key,generation:epoch,loading:false,rows:initial,status:null});
    if(timer!==undefined)clearTimeout(timer);controller.signal.removeEventListener('abort',onAbort);
    const ready=rows.filter(row=>row.thumbnail!==null);let next=0;
    async function worker(){while(active()&&next<ready.length){const row=ready[next++]!;
     try{const bytes=await readAnimalPhotoBytes(binaryPath(row),row.thumbnail!.manifest,controller.signal);if(!active())return;
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>));if(!active())return;
      if(Array.from(digest,value=>value.toString(16).padStart(2,'0')).join('')!==row.thumbnail!.manifest.sha)throw new BatchError(503);
      const url=URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>],{type:'image/webp'}));if(!active()){safeRevoke(url);return;}urls.set(row.id,url);
      setState(old=>old.key===key&&old.generation===epoch?{...old,rows:{...old.rows,[row.id]:{...old.rows[row.id]!,url,loading:false,error:false}}}:old);
     }catch(error){if(!active())return;const status=error instanceof AnimalPhotoReadError||error instanceof BatchError?error.status:503;if(status===401||status===403||status===409){stop(status);return;}fail.current(row.id);}
    }}
    await Promise.all([worker(),worker()]);
   }).catch(error=>{if(active())stop(error instanceof BatchError?error.status:503);}).finally(()=>{if(timer!==undefined)clearTimeout(timer);controller.signal.removeEventListener('abort',onAbort);});
  }
  return()=>{generation.current++;controller.abort();if(timer!==undefined)clearTimeout(timer);revokeAll();if(!terminal)fail.current=()=>{};};
 },[key,retry]);
 const visible=state.key===key?state:{key,generation:0,loading:true,rows:{},status:null};
 return <Context.Provider value={{state:visible,fail:id=>{if(current.current===key&&generation.current===visible.generation)fail.current(id);}}}>{children}{visible.status!==null&&<div className="animal-grid-photos__error"><p role="alert">{statusMessage(visible.status)}</p>{![401,403,409].includes(visible.status)&&<button type="button" className="button" onClick={()=>{release.current();setRetry(value=>value+1);}}>목록 사진 다시 조회</button>}</div>}</Context.Provider>;
}
export function AnimalGridPhotoCell({id,version,name}:{id:string;version:number;name:string}){
 const context=useContext(Context),row=context?.state.rows[id];
 if(!context)return <span className="animal-grid-photo__text">사진 조회 불가</span>;
 if(context.state.status!==null||row?.error)return <span className="animal-grid-photo__text">사진 조회 불가</span>;
 if(context.state.loading||!row||row.version!==version||row.loading)return <span className="animal-grid-photo__loading" role="status" aria-label={name+' 사진 상태'}>사진 불러오는 중</span>;
 if(!row.thumbnail)return <span className="animal-grid-photo__text">사진 없음</span>;
 if(!row.url)return <span className="animal-grid-photo__text">사진 조회 불가</span>;
 return <img className="animal-grid-photo__image" src={row.url} alt={row.thumbnail.alt??name+' 사진'} width={row.thumbnail.manifest.width} height={row.thumbnail.manifest.height} onError={()=>context.fail(id)} onLoad={event=>{const image=event.currentTarget;if(image.naturalWidth!==row.thumbnail!.manifest.width||image.naturalHeight!==row.thumbnail!.manifest.height)context.fail(id);}}/>;
}
