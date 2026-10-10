import 'server-only';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {WordPressSource,CmsSourceError} from './wordpress-source';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
function invalid():never {throw new CmsSourceError('INVALID_REQUEST',400);}
async function emptyBody(request:Request):Promise<void> {
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))invalid();
  const reader=request.body?.getReader();if(!reader)invalid();
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(5000)]);
  let rejectAbort!:(reason:unknown)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));
  signal.addEventListener('abort',abort,{once:true});
  const chunks:Uint8Array[]=[];let size=0;
  try {
    signal.throwIfAborted();
    for(;;){const part=await Promise.race([reader.read(),aborted]);if(part.done)break;size+=part.value.byteLength;if(size>256)invalid();chunks.push(part.value);}
  }finally {signal.removeEventListener('abort',abort);void reader.cancel().catch(()=>{});reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let text:string;try {text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch {invalid();}
  if(!/^\s*\{\s*\}\s*$/.test(text!))invalid();
}
export function logoutMethodNotAllowed(head=false):Response {
  const response=Response.json({error:{code:'INVALID_REQUEST',message:'POST 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'POST'}});
  return head?new Response(null,{status:405,headers:response.headers}):response;
}
export async function logoutRequest(request:Request, source?:Pick<WordPressSource,'logout'>):Promise<Response> {
  if(request.method!=='POST')return logoutMethodNotAllowed(request.method==='HEAD');
  try {
    const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
    const config=loadConfig();
    if(request.headers.get('Origin')!==config.publicOrigin || request.headers.get('Sec-Fetch-Site')==='cross-site')throw new CmsSourceError('FORBIDDEN',403);
    const url=new URL(request.url);if(url.pathname!=='/api/cms/logout' || url.search)invalid();
    await emptyBody(request);request.signal.throwIfAborted();
    const result=await (source??new WordPressSource(config.sourceOrigin)).logout(cookie);
    if(!result || result.loggedOut!==true || Object.keys(result).length!==1)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    const name=cookie.slice(0,cookie.indexOf('='));
    // Native cookie path is '/' on the supported single-origin WordPress site.
    // Revocation also invalidates its other native auth-cookie variants.
    const expired=name+'=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'+(config.publicOrigin.startsWith('https:')?'; Secure':'');
    return Response.json({loggedOut:true},{headers:{...HEADERS,'Set-Cookie':expired}});
  }catch(error) {
    const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});
  }
}
