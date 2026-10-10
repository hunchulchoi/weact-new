import {MAX_ANIMAL_PHOTO_RESPONSE_BYTES} from '@/contracts/domain-animal-photos';
import {readLinkResponseJson} from './link-metadata-client';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_RESPONSE=MAX_ANIMAL_PHOTO_RESPONSE_BYTES;
const knownStatuses=new Set([401,403,404,409]);
export class AnimalPhotoListError extends Error {
 readonly status:number;
 constructor(status=503){super('Photo list unavailable');this.status=knownStatuses.has(status)?status:503;}
}
/** Current, read-only domain photo metadata. No processing mutation or arbitrary media URL. */
export async function requestAnimalPhotoList(id:string,version:number,incoming:AbortSignal):Promise<unknown>{
 if(!UUID.test(id) || !Number.isSafeInteger(version) || version<1)throw new AnimalPhotoListError();
 const controller=new AbortController();
 const abort=()=>controller.abort();incoming.addEventListener('abort',abort,{once:true});if(incoming.aborted)abort();
 let rejectAbort!:(error:AnimalPhotoListError)=>void;
 const aborted=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});
 const onAbort=()=>rejectAbort(new AnimalPhotoListError());controller.signal.addEventListener('abort',onAbort,{once:true});if(controller.signal.aborted)onAbort();
 const timer=setTimeout(abort,15000);
 let response:Response|undefined;
 const operation=(async()=>{
  if(controller.signal.aborted)throw new AnimalPhotoListError();
  response=await fetch('/api/cms/animals/'+id+'/photos?version='+version,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
  if(controller.signal.aborted){if(response.body && !response.body.locked)void response.body.cancel().catch(()=>{});throw new AnimalPhotoListError();}
  if(response.status!==200)throw new AnimalPhotoListError(response.status);
  // Existing client reader checks MIME, wire cap, decoded byte cap, UTF-8 and duplicate keys.
  // Decoded compressed bytes need not equal Content-Length, which describes the wire body.
  const value=await readLinkResponseJson(response,controller.signal,MAX_RESPONSE);
  if(controller.signal.aborted)throw new AnimalPhotoListError();
  return value;
 })();
 try{return await Promise.race([operation,aborted]);}
 catch(error){throw error instanceof AnimalPhotoListError?error:new AnimalPhotoListError();}
 finally{
  clearTimeout(timer);incoming.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',onAbort);controller.abort();
  if(response?.body && !response.body.locked)void response.body.cancel().catch(()=>{});
  void operation.catch(()=>{});
 }
}
