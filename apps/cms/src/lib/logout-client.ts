import {readLinkResponseJson} from './link-metadata-client';
export const LOGOUT_ERROR='로그아웃하지 못했습니다. 다시 시도해 주세요.';
async function wait<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
 let reject!:(error:Error)=>void;const cancelled=new Promise<never>((_,fail)=>{reject=fail;});
 const abort=()=>reject(new Error(LOGOUT_ERROR));signal.addEventListener('abort',abort,{once:true});
 try{signal.throwIfAborted();return await Promise.race([operation,cancelled]);}finally{signal.removeEventListener('abort',abort);}
}
/** A fixed same-origin command: no credentials, redirect target or upstream messages in JSON. */
export async function requestLogout(signal?:AbortSignal,fetcher:typeof fetch=fetch):Promise<{loggedOut:true}>{
 const combined=AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(10000)]);
 try{
  combined.throwIfAborted();
  const response=await wait(fetcher('/api/cms/logout',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:combined,headers:{'Content-Type':'application/json'},body:'{}'}),combined);
  // The native session endpoint confirms revocation with an empty 204 response.
  if(response.redirected)throw new Error();
  if(response.status===204){combined.throwIfAborted();return {loggedOut:true};}
  if(response.status!==200)throw new Error();
  const value=await readLinkResponseJson(response,combined,8192);combined.throwIfAborted();
  if(!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==1 || !Object.hasOwn(value,'loggedOut') || (value as {loggedOut:unknown}).loggedOut!==true)throw new Error();
  return {loggedOut:true};
 }catch{throw new Error(LOGOUT_ERROR);}
}
export function navigateAfterLogout(navigate:(path:string)=>void=path=>window.location.assign(path)):void{navigate('/admin');}
