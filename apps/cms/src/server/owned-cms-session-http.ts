import {CmsSessionError} from '../application/cms-session-resolver';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';

export const OWNED_CMS_SESSION_COOKIE='__Host-weact-cms';
const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
type Resolve=(token:string)=>Promise<OwnedSessionProof>;
function response(status:number,code:string,headers:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...headers}});}
export function readOwnedCmsSessionToken(request:Request):string|null{
 const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];
 for(const part of raw.split(';')){const at=part.indexOf('=');if(at>=0&&part.slice(0,at).trim()===OWNED_CMS_SESSION_COOKIE)values.push(part.slice(at+1).trim());}
 return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;
}
function proof(value:unknown,now:number):OwnedSessionProof|null{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==4)return null;
 const row=value as Record<string,unknown>;
 if(typeof row.actorId!=='string'||!row.actorId||!row.actorId.isWellFormed()||[...row.actorId].length>128||Buffer.byteLength(row.actorId)>512||/\p{Cc}/u.test(row.actorId))return null;
 if(typeof row.sessionId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.sessionId)||!Number.isSafeInteger(row.expiresAt)||(row.expiresAt as number)<=now||typeof row.identityVersion!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.identityVersion))return null;
 return {actorId:row.actorId,sessionId:row.sessionId,expiresAt:row.expiresAt as number,identityVersion:row.identityVersion};
}
/** Verifies only a Next-issued opaque cookie against the current PostgreSQL session and identity. */
export function createOwnedCmsSessionHandler(options:{publicOrigin:string;resolve:Resolve;now?:()=>number}){
 const publicUrl=new URL(options.publicOrigin);if(publicUrl.protocol!=='https:'||publicUrl.username||publicUrl.password||publicUrl.pathname!=='/'||publicUrl.search||publicUrl.hash)throw new Error('Invalid CMS public origin');const expectedOrigin=publicUrl.origin;
 return async function handle(request:Request):Promise<Response>{
  if(request.method!=='GET')return response(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  const url=new URL(request.url);if(url.origin!==expectedOrigin||url.pathname!=='/api/cms/session'||url.search||url.hash)return response(400,'INVALID_REQUEST');
  if(request.headers.get('origin')!==expectedOrigin||request.headers.get('sec-fetch-site')==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
  const bearer=readOwnedCmsSessionToken(request);if(!bearer)return response(401,'AUTH_REQUIRED');
  try{
   const current=proof(await options.resolve(bearer),options.now?.()??Date.now());if(!current)return response(503,'SOURCE_UNAVAILABLE');
   return Response.json({authenticated:true,actorId:current.actorId,expiresAt:new Date(current.expiresAt).toISOString()},{status:200,headers:HEADERS});
  }catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return response(401,'AUTH_REQUIRED');return response(503,'SOURCE_UNAVAILABLE');}
 };
}
