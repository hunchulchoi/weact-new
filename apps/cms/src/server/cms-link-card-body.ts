import 'server-only';
import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import {normalizeLinkCard} from '@/lib/link-card';
import {validateLinkCardMetadata} from '@/lib/link-card-metadata';

type Node=DefaultTreeAdapterMap['node'];
type Element=DefaultTreeAdapterMap['element'];
type Card={url:string;title:string;source:string;description:string|null;fetchedAt:string|null};
const HTML='http://www.w3.org/1999/xhtml';
const open=(version:1|2)=>`<!-- wp:html {"weactNextCms":1,"weactLinkCard":${version}} -->`;
const CLOSE='<!-- /wp:html -->';
function escape(text:string):string {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
}
function element(node:Node|undefined,tag:string):node is Element {
  return !!node && 'tagName' in node && node.tagName===tag && node.namespaceURI===HTML
    && !!node.sourceCodeLocation?.startTag && !!node.sourceCodeLocation.endTag;
}
function attrs(node:Element,names:string[]):Record<string,string>|null {
  if(node.attrs.length!==names.length || node.attrs.some(a=>a.namespace || a.prefix || !names.includes(a.name))
    || new Set(node.attrs.map(a=>a.name)).size!==names.length)return null;
  return Object.fromEntries(node.attrs.map(a=>[a.name,a.value]));
}
function text(node:Element):string|null {
  if(node.attrs.length || node.childNodes.length!==1)return null;
  const value=node.childNodes[0];
  return value?.nodeName==='#text' && 'value' in value ? value.value : null;
}
/** Restrict entities to a vocabulary shared by the native HTML4 and editor HTML5 parsers. */
function entities(raw:string):boolean {
  let cursor=0;
  for(;;){
    const index=raw.indexOf('&',cursor);if(index===-1)return true;
    const match=/^&(?:(amp|lt|gt|quot|apos|nbsp)|#([0-9]+)|#[xX]([0-9a-fA-F]+));/.exec(raw.slice(index));
    if(!match)return false;
    if(!match[1]){
      const scalar=Number.parseInt(match[2]??match[3]!,match[2]?10:16);
      if(!Number.isInteger(scalar) || scalar<0x20 || scalar>0x10ffff
        || (scalar>=0x7f && scalar<=0x9f) || (scalar>=0xd800 && scalar<=0xdfff)
        || (scalar>=0xfdd0 && scalar<=0xfdef) || (scalar&0xffff)===0xfffe || (scalar&0xffff)===0xffff)return false;
    }
    cursor=index+match[0].length;
  }
}
function value(node:Node,native:boolean,raw:string,nativeVersion?:1|2):Card|null {
  if(!element(node,'aside') || node.parentNode?.nodeName!=='#document-fragment' || node.childNodes.length!==1)return null;
  const version=native?nativeVersion:Number(node.attrs.find(a=>a.name==='data-weact-link-card')?.value);
  if(version!==1 && version!==2)return null;
  const outer=attrs(node,version===1?[native?'class':'data-weact-link-card']:[native?'class':'data-weact-link-card','data-fetched-at']);
  if(!outer || (native ? outer.class!=='weact-link-card' : outer['data-weact-link-card']!==String(version)))return null;
  const anchor=node.childNodes[0];
  if(!element(anchor,'a') || (anchor.childNodes.length!==2 && (version!==2 || anchor.childNodes.length!==3)))return null;
  const a=attrs(anchor,native?['href','rel']:['href']);
  if(!a || (native && a.rel!=='noopener noreferrer'))return null;
  const [strong,span,paragraph]=anchor.childNodes;
  if(!element(strong,'strong') || !element(span,'span'))return null;
  const title=text(strong),source=text(span);
  if(title===null || source===null)return null;
  if(paragraph && !element(paragraph,'p'))return null;
  const description=paragraph?text(paragraph as Element):null;
  if(paragraph && description===null)return null;
  const metadata=validateLinkCardMetadata(description,version===2?outer['data-fetched-at']:null);
  if(!metadata)return null;
  const card=normalizeLinkCard(a.href!,title);
  const location=node.sourceCodeLocation!;
  if(!card || card.url!==a.href || card.title!==title || card.source!==source
    || !entities(raw.slice(location.startOffset,location.endOffset)))return null;
  // Parse repairs and unexpected wrappers cannot become editable supported cards.
  const expectedTags=['aside','a','strong','strong','span','span',...(paragraph?['p','p']:[]),'a','aside'];
  const fragment=raw.slice(location.startOffset,location.endOffset);
  const tags=[...fragment.matchAll(/<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g)].map(match=>match[1]!.toLowerCase());
  if(tags.join(',')!==expectedTags.join(','))return null;
  return {...card,...metadata};
}
function description(card:Card):string {
  return card.description===null?'':`<p>${escape(card.description)}</p>`;
}
function wire(card:Card):string {
  const outer=card.fetchedAt===null?'data-weact-link-card="1"':`data-weact-link-card="2" data-fetched-at="${card.fetchedAt}"`;
  return `<aside ${outer}><a href="${escape(card.url)}"><strong>${escape(card.title)}</strong><span>${escape(card.source)}</span>${description(card)}</a></aside>`;
}
function native(card:Card):string {
  const href=escape(card.url).replaceAll('&#039;','&apos;');
  const outer=card.fetchedAt===null?'class="weact-link-card"':`class="weact-link-card" data-fetched-at="${card.fetchedAt}"`;
  return `${open(card.fetchedAt===null?1:2)}\n<aside ${outer}><a href="${href}" rel="noopener noreferrer"><strong>${escape(card.title)}</strong><span>${escape(card.source)}</span>${description(card)}</a></aside>\n${CLOSE}`;
}
export function isEditorLinkCard(node:Node,source:string):boolean {
  return value(node,false,source)!==null;
}
function newline(node:Node|undefined):boolean {
  return !!node && node.nodeName==='#text' && 'value' in node && node.value==='\n';
}
/** Convert only the exact marked block emitted by the controlled native writer. */
export function convertNativeLinkCards(raw:string):string {
  if(!raw.isWellFormed() || Buffer.byteLength(raw,'utf8')>2097152)return raw;
  let malformed=false;
  const document=parseFragment(raw,{sourceCodeLocationInfo:true,onParseError:()=>{malformed=true;}});
  if(malformed)return raw;
  const edits:{start:number;end:number;wire:string}[]=[];
  const nodes=document.childNodes;
  for(let i=0;i<nodes.length;i++){
    const open=nodes[i],card=nodes[i+2],close=nodes[i+4];
    if(!open || open.nodeName!=='#comment' || !('data' in open))continue;
    const version=open.data===' wp:html {"weactNextCms":1,"weactLinkCard":1} '?1:open.data===' wp:html {"weactNextCms":1,"weactLinkCard":2} '?2:null;
    if(version===null || !newline(nodes[i+1]) || !card || !newline(nodes[i+3])
      || !close || close.nodeName!=='#comment' || !('data' in close) || close.data!==' /wp:html ')continue;
    const parsed=value(card,true,raw,version),start=open.sourceCodeLocation?.startOffset,end=close.sourceCodeLocation?.endOffset;
    if(!parsed || start===undefined || end===undefined || raw.slice(start,end)!==native(parsed))continue;
    edits.push({start,end,wire:wire(parsed)});i+=4;
  }
  let output=raw;
  for(const edit of edits.reverse())output=output.slice(0,edit.start)+edit.wire+output.slice(edit.end);
  return output;
}
