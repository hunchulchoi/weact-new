import 'server-only';
import {parse,type DefaultTreeAdapterMap} from 'parse5';
import {normalizeLinkCard} from '@/lib/link-card';
import type {LinkMetadataResult} from '@/contracts/link-metadata';
type Element=DefaultTreeAdapterMap['element'];
type Node=DefaultTreeAdapterMap['node'];
type Key='og:title'|'og:description'|'title'|'description';
const HTML='http://www.w3.org/1999/xhtml';
const INPUT_ERROR='Invalid link metadata input';
function clean(value:string,max:number):string|null {
  // Ordinary HTML line whitespace can be folded; other controls and bidi overrides cannot.
  const folded=value.replace(/[\t\r\n]/g,' ');
  if(!folded.isWellFormed() || /[\p{Cc}\p{Bidi_Control}\ufffd<>]/u.test(folded) || /\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(folded))return null;
  const text=folded.normalize('NFC').trim().replace(/\s+/gu,' ');
  return text && text.length<=max?text:null;
}
function element(node:Node,tag:string):node is Element {return 'tagName' in node && node.tagName===tag && node.namespaceURI===HTML;}
function attribute(node:Element,name:string):string|null {return node.attrs.find(attr=>attr.name===name && !attr.namespace && !attr.prefix)?.value??null;}
/** Read only head metadata. Parsing performs entity decoding once; no body HTML or URLs are returned. */
export function extractLinkMetadata(html:string,url:string,fetchedAt:string):LinkMetadataResult {
  const identity=normalizeLinkCard(url,'링크');
  let validTime=false;
  try{validTime=typeof fetchedAt==='string' && new Date(fetchedAt).toISOString()===fetchedAt;}catch{/* Invalid dates never become a fabricated successful fetch time. */}
  if(!identity || !validTime || typeof html!=='string' || !html.isWellFormed() || Buffer.byteLength(html,'utf8')>512*1024)throw new Error(INPUT_ERROR);
  const duplicateAttrs:number[]=[];
  const document=parse(html,{sourceCodeLocationInfo:true,onParseError:error=>{if(error.code==='duplicate-attribute')duplicateAttrs.push(error.startOffset);}});
  const root=document.childNodes.find(node=>element(node,'html'));
  const head=root && 'childNodes' in root?root.childNodes.find(node=>element(node,'head')):undefined;
  const values:Record<Key,(string|null)[]>={'og:title':[],'og:description':[],title:[],description:[]};
  if(head && 'childNodes' in head)for(const node of head.childNodes){
    if(element(node,'title')){
      const value=node.childNodes.every(child=>child.nodeName==='#text' && 'value' in child)?node.childNodes.map(child=>'value' in child?child.value:'').join(''):null;
      values.title.push(value);continue;
    }
    if(!element(node,'meta'))continue;
    const property=attribute(node,'property')?.trim().toLowerCase(),name=attribute(node,'name')?.trim().toLowerCase();
    const keys:Key[]=[];
    if(property==='og:title' || property==='og:description')keys.push(property);
    if(name==='description')keys.push('description');
    const location=node.sourceCodeLocation?.startTag;
    const ambiguous=keys.length>1 || !!location && duplicateAttrs.some(offset=>offset>=location.startOffset && offset<location.endOffset);
    for(const key of keys)values[key].push(ambiguous?null:attribute(node,'content'));
  }
  const select=(primary:Key,fallback:Key,max:number):string|null=>{
    const candidates=values[primary].length?values[primary]:values[fallback];
    return candidates.length===1 && candidates[0]!==null?clean(candidates[0]!,max):null;
  };
  return {url:identity.url,title:select('og:title','title',300),description:select('og:description','description',500),source:identity.source,provider:identity.provider,videoId:identity.videoId,fetchedAt};
}

/** Internal candidate only: never sent to a browser or fetched without the public-IP transport. */
export function extractLinkThumbnailCandidate(html:string,url:string):string|null {
  if(typeof html!=='string' || !html.isWellFormed() || Buffer.byteLength(html,'utf8')>512*1024 || !normalizeLinkCard(url,'링크'))return null;
  const duplicates:number[]=[];
  const document=parse(html,{sourceCodeLocationInfo:true,onParseError:error=>{if(error.code==='duplicate-attribute')duplicates.push(error.startOffset);}});
  const root=document.childNodes.find(node=>element(node,'html'));
  const head=root && 'childNodes' in root?root.childNodes.find(node=>element(node,'head')):undefined;
  const candidates:(string|null)[]=[];
  if(head && 'childNodes' in head)for(const node of head.childNodes){
    if(!element(node,'meta') || attribute(node,'property')?.trim().toLowerCase()!=='og:image')continue;
    const location=node.sourceCodeLocation?.startTag;
    const ambiguous=attribute(node,'name')!==null || !!location && duplicates.some(offset=>offset>=location.startOffset && offset<location.endOffset);
    candidates.push(ambiguous?null:attribute(node,'content'));
  }
  if(candidates.length!==1 || !candidates[0])return null;
  const raw=candidates[0];if(raw.length>2048 || /[\s\\#\u0000-\u001f\u007f-\u009f]/.test(raw))return null;
  try{
    // Check original authority before WHATWG can erase an explicit default port.
    const absolute=/^[a-z][a-z0-9+.-]*:/i.test(raw)?raw:raw.startsWith('//')?'https:'+raw:new URL(raw,url).href;
    return normalizeLinkCard(absolute,'링크')?.url??null;
  }catch{return null;}
}
