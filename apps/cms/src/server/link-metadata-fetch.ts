import 'server-only';
import {resolve4} from 'node:dns/promises';
import {request,type RequestOptions} from 'node:https';
import {isIP} from 'node:net';
import {checkServerIdentity,type TLSSocket} from 'node:tls';
import type {ClientRequest,IncomingMessage} from 'node:http';
import {normalizeLinkCard} from '../lib/link-card';

const REDIRECTS=new Set([301,302,303,307,308]);
export class LinkMetadataFetchError extends Error {
  constructor(){super('링크 정보를 불러올 수 없습니다.');this.name='LinkMetadataFetchError';}
}
/** Conservative IPv4-only policy; every IANA special-purpose prefix is excluded. */
export function isPublicMetadataAddress(address:string):boolean {
  if(typeof address!=='string' || isIP(address)!==4)return false;
  const octets=address.split('.').map(Number);
  const a=octets[0]!,b=octets[1]!,c=octets[2]!;
  return a!==0 && a!==10 && a!==127 && a<224
    && !(a===100 && b>=64 && b<=127) && !(a===169 && b===254)
    && !(a===172 && b>=16 && b<=31)
    && !(a===192 && ((b===0 && (c===0 || c===2)) || (b===31 && c===196)
      || (b===52 && c===193) || (b===88 && c===99) || b===168 || (b===175 && c===48)))
    && !(a===198 && (b===18 || b===19 || (b===51 && c===100)))
    && !(a===203 && b===0 && c===113);
}
function canonical(raw:string):URL {
  const link=normalizeLinkCard(raw,'link');if(!link)throw new LinkMetadataFetchError();
  return new URL(link.url);
}
function abortable<T>(promise:Promise<T>,signal:AbortSignal):Promise<T> {
  return new Promise((resolve,reject)=>{
    const stop=()=>reject(new LinkMetadataFetchError());
    signal.addEventListener('abort',stop,{once:true});
    promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop)).catch(()=>{});
    if(signal.aborted)stop();
  });
}
function peer(socket:TLSSocket,address:string,tls=true):boolean {
  return socket.remoteAddress===address && isPublicMetadataAddress(socket.remoteAddress)
    && socket.remotePort===443 && (!tls || (socket.encrypted===true && socket.authorized===true));
}
type Profile='html'|'thumbnail'|'youtube-oembed';
type Reply={status:number;location?:string;bytes?:Uint8Array;mime?:string};
function byteRequest(url:URL,address:string,signal:AbortSignal,profile:Profile):Promise<Reply> {
  const maxBytes=profile==='html'?512*1024:profile==='youtube-oembed'?64*1024:2*1024*1024;
  return new Promise((resolve,reject)=>{
    let req:ClientRequest|undefined,res:IncomingMessage|undefined,settled=false;
    const cleanup=()=>signal.removeEventListener('abort',fail);
    const fail=()=>{if(settled)return;settled=true;cleanup();res?.destroy();req?.destroy();reject(new LinkMetadataFetchError());};
    const done=(reply:Reply)=>{if(settled)return;settled=true;cleanup();resolve(reply);};
    if(signal.aborted){fail();return;}
    signal.addEventListener('abort',fail,{once:true});
    const options:RequestOptions & {autoSelectFamily:boolean}={
      protocol:'https:',hostname:url.hostname,port:443,path:url.pathname+url.search,method:'GET',
      agent:false,family:4,autoSelectFamily:false,servername:url.hostname,rejectUnauthorized:true,
      checkServerIdentity,maxHeaderSize:16*1024,
      headers:{Accept:profile==='html'?'text/html,application/xhtml+xml':profile==='youtube-oembed'?'application/json':'image/jpeg,image/png,image/webp','Accept-Encoding':'identity','User-Agent':profile==='thumbnail'?'WeactLinkThumbnail/1.0':'WeactLinkMetadata/1.0',Connection:'close'},
      lookup:(hostname,lookupOptions,callback)=>{
        if(hostname!==url.hostname || signal.aborted){callback(new LinkMetadataFetchError(),'',4);return;}
        if(typeof lookupOptions==='object' && lookupOptions.all)callback(null,[{address,family:4}]);
        else callback(null,address,4);
      },
    };
    try {
      req=request(options,message=>{
        res=message;
        res.on('error',fail);res.on('aborted',fail);
        if(settled || signal.aborted || !peer(res.socket as TLSSocket,address)){fail();res.destroy();return;}
        const status=res.statusCode??0;
        if(REDIRECTS.has(status)){
          const location=res.headers.location;
          if(typeof location!=='string' || location.length>2048){fail();return;}
          done({status,location});res.destroy();return;
        }
        const type=res.headers['content-type'],encoding=res.headers['content-encoding'],length=res.headers['content-length'];
        const supportedType=typeof type==='string' && (profile==='html'?/^(?:text\/html|application\/xhtml\+xml)(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(type):profile==='youtube-oembed'?/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(type):/^image\/(?:jpeg|png|webp)$/i.test(type));
        if(status!==200 || !supportedType
          || (encoding!==undefined && encoding!=='identity')
          || (length!==undefined && (typeof length!=='string' || !/^(?:0|[1-9][0-9]*)$/.test(length) || Number(length)>maxBytes))){fail();return;}
        const chunks:Buffer[]=[];let bytes=0;
        res.on('data',(chunk:Buffer)=>{
          if(settled)return;
          if(!Buffer.isBuffer(chunk) || signal.aborted || !peer(res!.socket as TLSSocket,address)){fail();return;}
          bytes+=chunk.length;if(bytes>maxBytes){fail();return;}chunks.push(chunk);
        });
        res.on('end',()=>{
          if(settled)return;
          if(signal.aborted || !res!.complete || !peer(res!.socket as TLSSocket,address) || (length!==undefined && Number(length)!==bytes)){fail();return;}
          done({status,bytes:Buffer.concat(chunks,bytes),mime:(type as string).toLowerCase()});
        });
        res.on('close',()=>{if(!settled)fail();});
      });
      req.on('error',fail);
      req.on('socket',socket=>{
        socket.once('connect',()=>{if(!peer(socket as TLSSocket,address,false))fail();});
        socket.once('secureConnect',()=>{if(!peer(socket as TLSSocket,address))fail();});
      });
      req.end();
    }catch{fail();}
  });
}
export type LinkMetadataFetchOptions={beforeRequest?:(hostname:string,hopIndex:number)=>void};
/** No cookies, proxies, connection reuse, compressed bodies, IPv6 or hostname DNS fallback. */
export async function fetchPublicBytes(raw:string,profile:Profile,signal?:AbortSignal,options:LinkMetadataFetchOptions={}):Promise<{url:string;bytes:Uint8Array;mime:string}> {
  const controller=new AbortController();
  const stop=()=>controller.abort();
  const timer=setTimeout(stop,5000);timer.unref?.();
  signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
  let hookError:unknown,hookFailed=false;
  try {
    if(profile!=='html' && profile!=='thumbnail' && profile!=='youtube-oembed')throw new LinkMetadataFetchError();
    let url:URL;
    if(profile==='youtube-oembed'){
      const parsed=new URL(raw),id=parsed.searchParams.get('url')?.match(/^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/)?.[1];
      if(parsed.protocol!=='https:' || parsed.hostname!=='www.youtube.com' || parsed.port || parsed.username || parsed.password || parsed.hash || parsed.pathname!=='/oembed'
        || parsed.searchParams.get('format')!=='json' || parsed.searchParams.size!==2 || !id || parsed.href!==raw)throw new LinkMetadataFetchError();
      url=parsed;
    }else url=canonical(raw);
    const seen=new Set<string>();
    for(let hop=0;hop<=2;hop++){
      if(controller.signal.aborted || seen.has(url.href))throw new LinkMetadataFetchError();seen.add(url.href);
      try{options.beforeRequest?.(url.hostname,hop);}catch(error){hookFailed=true;hookError=error;throw error;}
      const answers=await abortable(resolve4(url.hostname),controller.signal);
      if(controller.signal.aborted || !Array.isArray(answers) || !answers.length || answers.length>32 || answers.some(address=>!isPublicMetadataAddress(address)))throw new LinkMetadataFetchError();
      const response=await byteRequest(url,answers[0]!,controller.signal,profile);
      if(response.bytes!==undefined)return {url:url.href,bytes:response.bytes,mime:response.mime!};
      if(profile==='youtube-oembed')throw new LinkMetadataFetchError();
      const location=response.location!;
      // Validate original authority before WHATWG URL can hide explicit default ports.
      if(!location || /[\s\\#\u0000-\u001f\u007f-\u009f]/.test(location))throw new LinkMetadataFetchError();
      if(/^https?:/i.test(location))url=canonical(location);
      else if(location.startsWith('//'))url=canonical('https:'+location);
      else url=canonical(new URL(location,url).href);
    }
    throw new LinkMetadataFetchError();
  }catch(error){
    // Only a trusted code-level quota hook can propagate its own safe typed rejection.
    if(hookFailed && error===hookError)throw error;
    throw new LinkMetadataFetchError();
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
}
export type YoutubeOembedResult={title:string;thumbnailUrl:string|null};
/** Uses only YouTube's fixed oEmbed endpoint for an already validated video id. */
export async function fetchYoutubeOembed(videoId:string,signal?:AbortSignal,options:LinkMetadataFetchOptions={}):Promise<YoutubeOembedResult>{
  if(!/^[A-Za-z0-9_-]{11}$/.test(videoId))throw new LinkMetadataFetchError();
  const watch=`https://www.youtube.com/watch?v=${videoId}`;
  const endpoint=`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`;
  const response=await fetchPublicBytes(endpoint,'youtube-oembed',signal,options);
  let data:unknown;
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(response.bytes));}catch{throw new LinkMetadataFetchError();}
  if(!data || typeof data!=='object' || Array.isArray(data) || Object.getPrototypeOf(data)!==Object.prototype)throw new LinkMetadataFetchError();
  const value=data as Record<string,unknown>,rawThumbnail=value.thumbnail_url;
  let thumbnailUrl:string|null=null;
  if(typeof rawThumbnail==='string' && rawThumbnail.length<=2048){
    try{
      const candidate=new URL(rawThumbnail);
      if(candidate.protocol==='https:' && candidate.hostname==='i.ytimg.com' && !candidate.port && !candidate.username && !candidate.password && !candidate.hash && !candidate.search
        && new RegExp(`^/vi/${videoId}/[A-Za-z0-9._-]+\\.(?:jpe?g|png|webp)$`,'i').test(candidate.pathname) && candidate.href===rawThumbnail)thumbnailUrl=candidate.href;
    }catch{/* Invalid thumbnails remain absent; they are never requested. */}
  }
  if(typeof value.title!=='string')throw new LinkMetadataFetchError();
  return {title:value.title,thumbnailUrl};
}
/** Existing HTML API retains fatal UTF8 decoding and its original response shape. */
export async function fetchPublicHtml(raw:string,signal?:AbortSignal,options:LinkMetadataFetchOptions={}):Promise<{url:string;html:string}> {
  const response=await fetchPublicBytes(raw,'html',signal,options);
  try{return {url:response.url,html:new TextDecoder('utf-8',{fatal:true}).decode(response.bytes)};}catch{throw new LinkMetadataFetchError();}
}
