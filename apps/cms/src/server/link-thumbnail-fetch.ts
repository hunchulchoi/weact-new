import 'server-only';
import {fetchPublicBytes,LinkMetadataFetchError,type LinkMetadataFetchOptions} from './link-metadata-fetch';
export type LinkThumbnailMime='image/jpeg'|'image/png'|'image/webp';
export class LinkThumbnailFetchError extends Error {
 constructor(){super('링크 사진을 불러올 수 없습니다.');this.name='LinkThumbnailFetchError';}
}
/** Shares every DNS, TLS, peer, redirect and deadline fence with the HTML transport. */
export async function fetchPublicThumbnail(raw:string,signal?:AbortSignal,options:LinkMetadataFetchOptions={}):Promise<{url:string;bytes:Uint8Array;mime:LinkThumbnailMime}> {
 try{
  const response=await fetchPublicBytes(raw,'thumbnail',signal,options);
  if(!['image/jpeg','image/png','image/webp'].includes(response.mime))throw new LinkThumbnailFetchError();
  return {...response,mime:response.mime as LinkThumbnailMime};
 }catch(error){
  if(error instanceof LinkMetadataFetchError)throw new LinkThumbnailFetchError();
  // A trusted quota callback owns its safe typed error; no transport exception is exposed.
  throw error;
 }
}
