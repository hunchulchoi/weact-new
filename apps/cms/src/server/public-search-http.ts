import 'server-only';
import type {CmsConfig} from './config';
import {loadConfig} from './config';
import {PublicSearchSource} from './public-search-source';
import {PublicContentSourceError} from './public-content-source';
import {publicSearchQuery,publicSearchUrl,publicSearchValue} from './public-search-value';
import type {PublicSearchPage,PublicSearchQuery} from '@/contracts/public-search';
const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const invalid=()=>new PublicContentSourceError('INVALID_REQUEST',400),unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
type Dependencies={config?:()=>CmsConfig;sourceFactory?:(origin:string)=>Pick<PublicSearchSource,'search'>};
function input(request:Request):PublicSearchQuery{
 const url=new URL(request.url);
 if(url.pathname!=='/public/search/suggestions'||url.hash||url.search.length>1500||[...url.searchParams.keys()].length!==1||url.searchParams.getAll('q').length!==1)throw invalid();
 const q=url.searchParams.get('q');if(q===null||url.search.slice(1)!==new URLSearchParams({q}).toString())throw invalid();
 try{return publicSearchQuery({q,page:1,mode:'suggest'});}catch{throw invalid();}
}
function object(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))throw unavailable();return value as Record<string,unknown>;
}
function array(value:unknown,limit:number):unknown[]{
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length>limit||Reflect.ownKeys(value).length!==value.length+1)throw unavailable();
 for(let index=0;index<value.length;index++)if(!Object.hasOwn(value,index))throw unavailable();return value;
}
function escape(text:string):string{return text.replace(/[&<>"']/g,char=>char==='&'?'&amp;':char==='<'?'&lt;':char==='>'?'&gt;':char==='"'?'&quot;':'&#039;');}
/** Reconstruct only fixed mark wrappers from bounded text segments for the
 * existing native-value validator. No source HTML is accepted or returned.
 */
function segmentMarkup(value:unknown,plain:unknown,bound:number):string{
 if(typeof plain!=='string'||!plain.isWellFormed()||new TextEncoder().encode(plain).byteLength>bound)throw unavailable();
 const segments=array(value,plain.length),texts:string[]=[],markup:string[]=[];let bytes=0;
 for(const value of segments){const segment=object(value,['text','highlight']);if(typeof segment.text!=='string'||!segment.text||!segment.text.isWellFormed()||typeof segment.highlight!=='boolean')throw unavailable();
  const text=segment.text;bytes+=new TextEncoder().encode(text).byteLength;if(bytes>bound)throw unavailable();texts.push(text);const encoded=escape(text);markup.push(segment.highlight?'<mark>'+encoded+'</mark>':encoded);
 }
 if(texts.join('')!==plain)throw unavailable();return markup.join('');
}
function verified(value:unknown,query:PublicSearchQuery):PublicSearchPage{
 const row=object(value,['query','mode','page','hasMore','terms','items']);if(row.query!==query.q||row.mode!=='suggest'||row.page!==1||typeof row.hasMore!=='boolean')throw unavailable();
 const terms=array(row.terms,32),items=array(row.items,6).map(value=>{
  const item=object(value,['title','excerpt','label','url','titleSegments','excerptSegments']);
  const url=publicSearchUrl(item.url);if(url!==item.url)throw unavailable();
  return{title:item.title,excerpt:item.excerpt,label:item.label,url,title_html:segmentMarkup(item.titleSegments,item.title,1200),excerpt_html:segmentMarkup(item.excerptSegments,item.excerpt,728)};
 });
 return publicSearchValue({query:row.query,page:row.page,has_more:row.hasMore,terms,items},query);
}
function safeError(error:unknown):PublicContentSourceError{
 if(error instanceof PublicContentSourceError){
  if(error.code==='INVALID_REQUEST'&&error.status===400)return invalid();
  if(error.code==='NOT_FOUND'&&error.status===404)return new PublicContentSourceError('NOT_FOUND',404);
  if(error.code==='CONFLICT'&&error.status===409)return new PublicContentSourceError('CONFLICT',409);
 }
 return unavailable();
}
export function publicSearchMethodNotAllowed(head=false):Response{
 const headers={...HEADERS,Allow:'GET'};return head?new Response(null,{status:405,headers}):Response.json({error:{code:'INVALID_REQUEST',message:'GET 요청이 필요합니다.'}},{status:405,headers});
}
export function createPublicSearchHandler(deps:Dependencies={}){
 return async(request:Request):Promise<Response>=>{
  if(request.method!=='GET')return publicSearchMethodNotAllowed(request.method==='HEAD');
  const controller=new AbortController(),signal=AbortSignal.any([request.signal,controller.signal]);let timer:ReturnType<typeof setTimeout>|undefined,abort:(()=>void)|undefined;
  try{
   if(signal.aborted)throw unavailable();
   const canceled=new Promise<never>((_,reject)=>{abort=()=>reject(unavailable());signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>controller.abort(),5000);});
   const operation=(async()=>{
    const query=input(request),config=(deps.config??loadConfig)(),source=(deps.sourceFactory??(origin=>new PublicSearchSource(origin,fetch,config.searchBackend)))(config.sourceOrigin);
    if(signal.aborted)throw unavailable();
    // The source has its own whole five-second stream deadline. This outer
    // guard also bounds custom/ignored-abort sources and discards late results.
    const result=await source.search(query);if(signal.aborted)throw unavailable();
    const page=verified(result,query);if(signal.aborted)throw unavailable();
    return Response.json(page,{headers:HEADERS});
   })();
   return await Promise.race([operation,canceled]);
  }catch(error){const safe=safeError(error);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});}
  finally{clearTimeout(timer);if(abort)signal.removeEventListener('abort',abort);controller.abort();}
 };
}
export const publicSearchRequest=createPublicSearchHandler();
