import 'server-only';
import sharp from 'sharp';
import {PublicContentSourceError} from './public-content-error';
/** The imported catalogue reference is the only authority for remote image reads. */
export async function readLegacyEditorPhoto(reference:unknown,signal:AbortSignal,fetcher:typeof fetch=fetch){
 if(!reference||typeof reference!=='object'||!('source_url' in reference)||typeof reference.source_url!=='string'||('rights_status' in reference&&reference.rights_status==='rejected'))throw new PublicContentSourceError('NOT_FOUND',404);
 let url:URL;try{url=new URL(reference.source_url);}catch{throw new PublicContentSourceError('NOT_FOUND',404);}
 if(url.origin!=='https://weactkorea.org'||url.username||url.password||url.search||url.hash||!/^\/base\/component\/board\/board_[0-9]+\/u_image\/[0-9]+\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(url.pathname))throw new PublicContentSourceError('NOT_FOUND',404);
 try{
  const response=await fetcher(url.href,{signal,redirect:'error',headers:{Accept:'image/jpeg,image/png,image/webp',Referer:'https://weactkorea.org/','User-Agent':'WEACT-CMS/1.0'},cache:'no-store'});
  if(!response.ok||!response.body||!/^image\/(jpeg|png|webp)(;|$)/i.test(response.headers.get('content-type')??'')||Number(response.headers.get('content-length')??0)>20*1024*1024)throw new Error();
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>20*1024*1024||signal.aborted)throw new Error();chunks.push(value);}}finally{await reader.cancel();}
  const original=Buffer.concat(chunks),decoder=sharp(original,{limitInputPixels:40000000,failOn:'error',animated:false});
  const metadata=await decoder.metadata();if(!['jpeg','png','webp'].includes(metadata.format??'')||(metadata.pages??1)!==1)throw new Error();
  const {data,info}=await decoder.rotate().resize({width:640,withoutEnlargement:true}).webp({quality:85}).toBuffer({resolveWithObject:true});
  if(signal.aborted||data.byteLength>20*1024*1024)throw new Error();
  return {bytes:new Uint8Array(data),mime:'image/webp',width:info.width,height:info.height};
 }catch{throw new PublicContentSourceError('SOURCE_UNAVAILABLE',503);}
}
