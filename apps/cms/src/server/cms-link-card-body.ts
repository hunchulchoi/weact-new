import 'server-only';
import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import {normalizeLinkCard} from '@/lib/link-card';
import {validateLinkCardMetadata} from '@/lib/link-card-metadata';
import {validateLinkCardThumbnail} from '@/lib/link-card-thumbnail';
import type {CmsPhotoAttrs} from '@/lib/editor/cms-photo';
import {convertNativePhotos,isEditorPhoto,type PhotoContext} from './cms-photo-body';

type Node=DefaultTreeAdapterMap['node'];
type Element=DefaultTreeAdapterMap['element'];
type Card={url:string;title:string;source:string;description:string|null;fetchedAt:string|null;thumbnail:CmsPhotoAttrs|null};
const HTML='http://www.w3.org/1999/xhtml';
const open=(version:1|2|3)=>`<!-- wp:html {"weactNextCms":1,"weactLinkCard":${version}} -->`;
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
function thumbnail(node:Node|undefined,native:boolean,raw:string,context?:PhotoContext,identity?:unknown):CmsPhotoAttrs|null {
  if(!context || !element(node,'figure'))return null;
  let figure=node;
  if(native){
    if(!identity || typeof identity!=='object' || Array.isArray(identity))return null;
    const row=identity as Record<string,unknown>;
    const keys=['id','weactNextCms','uuid','version','sha'];
    if(Object.keys(row).length!==5 || keys.some(key=>!Object.hasOwn(row,key)))return null;
    const marker={id:row.id,weactNextCms:row.weactNextCms,uuid:row.uuid,version:row.version,sha:row.sha};
    const location=node.sourceCodeLocation!;
    const original=`<!-- wp:image ${JSON.stringify(marker)} -->\n${raw.slice(location.startOffset,location.endOffset)}\n<!-- /wp:image -->`;
    const converted=convertNativePhotos(original,context);
    if(converted===original)return null;
    const parsed=parseFragment(converted,{sourceCodeLocationInfo:true}).childNodes[0];
    if(!element(parsed,'figure'))return null;
    figure=parsed;
  }
  if(!isEditorPhoto(figure,context))return null;
  const attributes=Object.fromEntries(figure.attrs.map(attribute=>[attribute.name,attribute.value]));
  const image=figure.childNodes[0] as Element,caption=figure.childNodes[1] as Element;
  if(caption.childNodes.length!==0)return null;
  const imageAttributes=Object.fromEntries(image.attrs.map(attribute=>[attribute.name,attribute.value]));
  return validateLinkCardThumbnail({attachment:Number(attributes['data-attachment']),uuid:attributes['data-uuid'],version:Number(attributes['data-version']),sha:attributes['data-sha'],src:imageAttributes.src,alt:imageAttributes.alt,caption:''},context);
}
function value(node:Node,native:boolean,raw:string,context?:PhotoContext,nativeVersion?:1|2|3,identity?:unknown):Card|null {
  if(!element(node,'aside') || node.parentNode?.nodeName!=='#document-fragment')return null;
  const version=native?nativeVersion:Number(node.attrs.find(a=>a.name==='data-weact-link-card')?.value);
  if(version!==1 && version!==2 && version!==3)return null;
  const outer=attrs(node,version===1?[native?'class':'data-weact-link-card']:[native?'class':'data-weact-link-card','data-fetched-at']);
  if(!outer || (native ? outer.class!=='weact-link-card' : outer['data-weact-link-card']!==String(version)))return null;
  if(node.childNodes.length!==(version===3?2:1))return null;
  const photo=version===3?thumbnail(node.childNodes[0],native,raw,context,identity):null;
  if(version===3 && !photo)return null;
  const anchor=node.childNodes[version===3?1:0];
  if(!element(anchor,'a') || (anchor.childNodes.length!==2 && (version===1 || anchor.childNodes.length!==3)))return null;
  const a=attrs(anchor,native?['href','rel']:['href']);
  if(!a || (native && a.rel!=='noopener noreferrer'))return null;
  const [strong,span,paragraph]=anchor.childNodes;
  if(!element(strong,'strong') || !element(span,'span'))return null;
  const title=text(strong),source=text(span);
  if(title===null || source===null)return null;
  if(paragraph && !element(paragraph,'p'))return null;
  const description=paragraph?text(paragraph as Element):null;
  if(paragraph && description===null)return null;
  const metadata=validateLinkCardMetadata(description,version!==1?outer['data-fetched-at']:null);
  if(!metadata)return null;
  const card=normalizeLinkCard(a.href!,title);
  const location=node.sourceCodeLocation!;
  if(!card || card.url!==a.href || card.title!==title || card.source!==source
    || !entities(raw.slice(location.startOffset,location.endOffset)))return null;
  // Parse repairs and unexpected wrappers cannot become editable supported cards.
  const expectedTags=['aside',...(photo?['figure','img','figcaption','figcaption','figure']:[]),'a','strong','strong','span','span',...(paragraph?['p','p']:[]),'a','aside'];
  const fragment=raw.slice(location.startOffset,location.endOffset);
  const tags=[...fragment.matchAll(/<\/?([a-zA-Z][\w:-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*>/g)].map(match=>match[1]!.toLowerCase());
  if(tags.join(',')!==expectedTags.join(','))return null;
  return {...card,...metadata,thumbnail:photo};
}
function description(card:Card):string {
  return card.description===null?'':`<p>${escape(card.description)}</p>`;
}
function photoWire(photo:CmsPhotoAttrs):string {
  return `<figure data-weact-photo="1" data-attachment="${photo.attachment}" data-uuid="${photo.uuid}" data-version="${photo.version}" data-sha="${photo.sha}"><img src="${escape(photo.src)}" alt="${escape(photo.alt)}"><figcaption></figcaption></figure>`;
}
function photoNative(photo:CmsPhotoAttrs,context:PhotoContext):string {
  const src=`https://weact-new.devfor.link/wp-json/weact/v1/cms-media/${context.id.slice(3)}/${photo.attachment}/${photo.uuid}/v${photo.version}/${photo.sha}/detail_960.webp`;
  return `<figure class="wp-block-image"><img src="${escape(src)}" alt="${escape(photo.alt).replaceAll('&#039;','&apos;')}" class="wp-image-${photo.attachment}" /><figcaption></figcaption></figure>`;
}
function wire(card:Card):string {
  const outer=card.fetchedAt===null?'data-weact-link-card="1"':`data-weact-link-card="${card.thumbnail?3:2}" data-fetched-at="${card.fetchedAt}"`;
  return `<aside ${outer}>${card.thumbnail?photoWire(card.thumbnail):''}<a href="${escape(card.url)}"><strong>${escape(card.title)}</strong><span>${escape(card.source)}</span>${description(card)}</a></aside>`;
}
function native(card:Card,context?:PhotoContext):string {
  const href=escape(card.url).replaceAll('&#039;','&apos;');
  const outer=card.fetchedAt===null?'class="weact-link-card"':`class="weact-link-card" data-fetched-at="${card.fetchedAt}"`;
  const photo=card.thumbnail;
  const marker=photo?`<!-- wp:html ${JSON.stringify({weactNextCms:1,weactLinkCard:3,thumbnail:{id:photo.attachment,weactNextCms:1,uuid:photo.uuid,version:photo.version,sha:photo.sha}})} -->`:open(card.fetchedAt===null?1:2);
  return `${marker}\n<aside ${outer}>${photo&&context?photoNative(photo,context):''}<a href="${href}" rel="noopener noreferrer"><strong>${escape(card.title)}</strong><span>${escape(card.source)}</span>${description(card)}</a></aside>\n${CLOSE}`;
}
export function isEditorLinkCard(node:Node,source:string,context?:PhotoContext):boolean {
  return value(node,false,source,context)!==null;
}
function newline(node:Node|undefined):boolean {
  return !!node && node.nodeName==='#text' && 'value' in node && node.value==='\n';
}
/** Convert only the exact marked block emitted by the controlled native writer. */
export function convertNativeLinkCards(raw:string,context?:PhotoContext):string {
  if(!raw.isWellFormed() || Buffer.byteLength(raw,'utf8')>2097152)return raw;
  let malformed=false;
  const document=parseFragment(raw,{sourceCodeLocationInfo:true,onParseError:()=>{malformed=true;}});
  if(malformed)return raw;
  const edits:{start:number;end:number;wire:string}[]=[];
  const nodes=document.childNodes;
  for(let i=0;i<nodes.length;i++){
    const open=nodes[i],card=nodes[i+2],close=nodes[i+4];
    if(!open || open.nodeName!=='#comment' || !('data' in open))continue;
    let version:1|2|3|null=open.data===' wp:html {"weactNextCms":1,"weactLinkCard":1} '?1:open.data===' wp:html {"weactNextCms":1,"weactLinkCard":2} '?2:null;
    let identity:unknown;
    if(version===null){
      const match=/^ wp:html (\{[\s\S]*\}) $/.exec(open.data);
      if(match){try{const marker:unknown=JSON.parse(match[1]!);if(marker && typeof marker==='object' && !Array.isArray(marker)){
        const row=marker as Record<string,unknown>;
        if(Object.keys(row).length===3 && row.weactNextCms===1 && row.weactLinkCard===3 && Object.hasOwn(row,'thumbnail')){version=3;identity=row.thumbnail;}
      }}catch{/* Keep malformed legacy source read-only. */}}
    }
    if(version===null || !newline(nodes[i+1]) || !card || !newline(nodes[i+3])
      || !close || close.nodeName!=='#comment' || !('data' in close) || close.data!==' /wp:html ')continue;
    const parsed=value(card,true,raw,context,version,identity),start=open.sourceCodeLocation?.startOffset,end=close.sourceCodeLocation?.endOffset;
    if(!parsed || start===undefined || end===undefined || raw.slice(start,end)!==native(parsed,context))continue;
    edits.push({start,end,wire:wire(parsed)});i+=4;
  }
  let output=raw;
  for(const edit of edits.reverse())output=output.slice(0,edit.start)+edit.wire+output.slice(edit.end);
  return output;
}
