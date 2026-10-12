import {CmsSessionError} from '../application/cms-session-resolver';
import type {OwnedPasswordCredential} from '../contracts/owned-cms-credentials';
import type {IssuedOwnedSession} from '../contracts/owned-cms-session-lifecycle';
import {cmsSourceJson} from './cms-source-json';
import {ownedCmsPublicOrigin,ownedCmsRequestUrl} from './owned-cms-origin';

export const OWNED_CMS_SESSION_COOKIE='__Host-weact-cms';
const MAX_BODY_BYTES=5*1024,BODY_TIMEOUT_MS=5000;
const HEADERS={'Cache-Control':'no-store','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Vary':'Cookie'};
type Issue=(credential:OwnedPasswordCredential)=>Promise<IssuedOwnedSession>;
type Submitted={kind:'credential';credential:OwnedPasswordCredential}|{kind:'demo'};
function response(status:number,code:string,headers:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...headers}});}
async function readBody(request:Request,declared:string|null):Promise<Uint8Array>{
 const reader=request.body?.getReader();if(!reader)throw new Error('invalid body');let timer:ReturnType<typeof setTimeout>|undefined,rejectDeadline:((reason:unknown)=>void)|undefined;
 const abort=()=>rejectDeadline?.(new Error('request aborted'));
 try{
  const deadline=new Promise<never>((_,reject)=>{rejectDeadline=reject;timer=setTimeout(()=>reject(new Error('body deadline')),BODY_TIMEOUT_MS);});request.signal.addEventListener('abort',abort,{once:true});if(request.signal.aborted)throw new Error('request aborted');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const part=await Promise.race([reader.read(),deadline]);if(request.signal.aborted)throw new Error('request aborted');if(part.done)break;
   if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')throw new Error('invalid chunk');const view=part.value as Uint8Array;size+=view.byteLength;if(size>MAX_BODY_BYTES)throw new Error('body too large');chunks.push(new Uint8Array(view.buffer,view.byteOffset,view.byteLength));
  }
  if(size===0||(declared!==null&&Number(declared)!==size))throw new Error('body length mismatch');const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
 }finally{
  clearTimeout(timer);request.signal.removeEventListener('abort',abort);try{void reader.cancel().catch(()=>{});}catch{/* Cleanup cannot replace a fixed response. */}try{reader.releaseLock();}catch{/* Never await a stalled body read. */}
 }
}
function credential(value:unknown):OwnedPasswordCredential|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==2)return null;
 const descriptors=Object.getOwnPropertyDescriptors(value);for(const key of ['login','password'])if(!descriptors[key]||!descriptors[key]!.enumerable||!Object.hasOwn(descriptors[key]!,'value'))return null;
 const login=descriptors.login!.value,password=descriptors.password!.value;
 if(typeof login!=='string'||!login||!login.isWellFormed()||[...login].length>60||Buffer.byteLength(login)>240||/[\u0000-\u001f\u007f]/.test(login))return null;
 if(typeof password!=='string'||!password||!password.isWellFormed()||password.length>4096||Buffer.byteLength(password)>4096)return null;
 return {login,password};
}
function submitted(value:unknown):Submitted|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;
 if(Reflect.ownKeys(value).length===1){const descriptor=Object.getOwnPropertyDescriptor(value,'demo');if(descriptor?.enumerable&&Object.hasOwn(descriptor,'value')&&descriptor.value===true)return {kind:'demo'};return null;}
 const parsed=credential(value);return parsed?{kind:'credential',credential:parsed}:null;
}
function receipt(value:unknown,now:number):IssuedOwnedSession|null{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==2)return null;
 const outer=Object.getOwnPropertyDescriptors(value);if(!outer.token||!outer.proof||!Object.hasOwn(outer.token,'value')||!Object.hasOwn(outer.proof,'value'))return null;
 const proof=outer.proof.value;if(!proof||typeof proof!=='object'||Object.getPrototypeOf(proof)!==Object.prototype||Reflect.ownKeys(proof).length!==4)return null;
 const row=proof as Record<string,unknown>,keys=['actorId','sessionId','expiresAt','identityVersion'];if(keys.some(key=>!Object.hasOwn(row,key)))return null;
 if(typeof outer.token.value!=='string'||!/^[a-f0-9]{64}$/.test(outer.token.value)||typeof row.actorId!=='string'||!row.actorId||!row.actorId.isWellFormed()||[...row.actorId].length>128||Buffer.byteLength(row.actorId)>512||/\p{Cc}/u.test(row.actorId))return null;
 if(typeof row.sessionId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.sessionId)||!Number.isSafeInteger(row.expiresAt)||(row.expiresAt as number)<=now||typeof row.identityVersion!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.identityVersion))return null;
 return {token:outer.token.value,proof:{actorId:row.actorId,sessionId:row.sessionId,expiresAt:row.expiresAt as number,identityVersion:row.identityVersion}};
}
export function createOwnedCmsLoginHandler(options:{publicOrigin:string;issue:Issue;demoCredential?:()=>OwnedPasswordCredential|null;now?:()=>number}){
 const expectedOrigin=ownedCmsPublicOrigin(options.publicOrigin);
 return async function handle(request:Request):Promise<Response>{
  if(request.method!=='POST')return response(405,'METHOD_NOT_ALLOWED',{Allow:'POST'});
  const url=ownedCmsRequestUrl(request,expectedOrigin);if(!url||url.pathname!=='/api/cms/login'||url.search||url.hash)return response(400,'INVALID_REQUEST');
  if(request.headers.get('origin')!==expectedOrigin||request.headers.get('sec-fetch-site')==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
  if(request.headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase()!=='application/json')return response(400,'INVALID_REQUEST');
  const length=request.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BODY_BYTES))return response(400,'INVALID_REQUEST');
  let parsed:Submitted|null;
  try{parsed=submitted(cmsSourceJson(await readBody(request,length)));}catch{return response(400,'INVALID_REQUEST');}
  if(!parsed)return response(400,'INVALID_REQUEST');
  let input:OwnedPasswordCredential|null;
  if(parsed.kind==='demo'){
   try{input=options.demoCredential?.()??null;}catch{return response(503,'SOURCE_UNAVAILABLE');}
   if(!input||!credential(input))return response(503,'DEMO_UNAVAILABLE');
  }else input=parsed.credential;
  const now=options.now?.()??Date.now();
  try{
   const issued=receipt(await options.issue(input),now);if(!issued)return response(503,'SOURCE_UNAVAILABLE');
   const maxAge=Math.floor((issued.proof.expiresAt-now)/1000);if(maxAge<1)return response(503,'SOURCE_UNAVAILABLE');
   const expires=new Date(issued.proof.expiresAt).toUTCString(),setCookie=`${OWNED_CMS_SESSION_COOKIE}=${issued.token}; Path=/; Max-Age=${maxAge}; Expires=${expires}; Secure; HttpOnly; SameSite=Lax`;
   return Response.json({authenticated:true,expiresAt:new Date(issued.proof.expiresAt).toISOString()},{status:200,headers:{...HEADERS,'Set-Cookie':setCookie}});
  }catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return response(401,'AUTH_REQUIRED');return response(503,'SOURCE_UNAVAILABLE');}
 };
}
