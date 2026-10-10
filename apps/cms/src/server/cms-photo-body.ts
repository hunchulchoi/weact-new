import 'server-only';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { editorMediaUrl } from '@/lib/cms-editor-media-url';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
export type PhotoContext = { resource: string; id: string };
type Photo = { id:number; weactNextCms:1; uuid:string; version:number; sha:string; alt:string; caption:string };
type PhotoIdentity = Pick<Photo, 'id' | 'weactNextCms' | 'uuid' | 'version' | 'sha'>;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA = /^[0-9a-f]{64}$/;
const WIRE_ATTRIBUTES = ['data-weact-photo','data-attachment','data-uuid','data-version','data-sha'];
const BLOCK_ATTRIBUTES = ['id','weactNextCms','uuid','version','sha'];

function positive(value:unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function decimal(value:string | undefined): number | null {
  if (!value || !/^[1-9][0-9]*$/.test(value)) return null;
  const number=Number(value);
  return positive(number) ? number : null;
}
function plain(value:unknown,maximum:number): value is string {
  return typeof value === 'string' && value.length <= maximum && value.isWellFormed()
    && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)
    && !/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(value);
}
function escape(value:string):string {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
}
function attributeEscape(value:string):string {
  // WordPress 7.1 KSES re-encodes decoded attribute apostrophes as named entities.
  return escape(value).replaceAll('&#039;','&apos;');
}
function element(node:Node | undefined,name:string): node is Element {
  return !!node && 'tagName' in node && node.tagName === name && node.namespaceURI === 'http://www.w3.org/1999/xhtml';
}
function exactAttrs(node:Element,names:string[]):Record<string,string> | null {
  if (node.attrs.length !== names.length || node.attrs.some(a=>a.namespace || a.prefix || !names.includes(a.name))
    || new Set(node.attrs.map(a=>a.name)).size !== names.length) return null;
  return Object.fromEntries(node.attrs.map(a=>[a.name,a.value]));
}
function caption(node:Element):string | null {
  if (node.attrs.length || (node.sourceCodeLocation && !node.sourceCodeLocation.endTag)) return null;
  if (!node.childNodes.length) return '';
  if (node.childNodes.length !== 1 || node.childNodes[0]!.nodeName !== '#text' || !('value' in node.childNodes[0]!)) return null;
  const text=node.childNodes[0]!.value;
  return plain(text,4000) ? text : null;
}
function nativeUrl(photo:PhotoIdentity,context:PhotoContext):string | null {
  if (!context || typeof context.id !== 'string' || !context.id.startsWith('wp:') || decimal(context.id.slice(3)) === null) return null;
  const url=`https://weact-new.devfor.link/wp-json/weact/v1/cms-media/${context.id.slice(3)}/${photo.id}/${photo.uuid}/v${photo.version}/${photo.sha}/detail_960.webp`;
  return editorMediaUrl(url,context) ? url : null;
}
function wireUrl(photo:PhotoIdentity,context:PhotoContext):string | null {
  const native=nativeUrl(photo,context);
  return native ? editorMediaUrl(native,context) : null;
}

/** Exact identity-bearing figure; its image URL must be bound to the current document. */
export function isEditorPhoto(node:Node,context?:PhotoContext):boolean {
  if (!context || !element(node,'figure')) return false;
  if (node.sourceCodeLocation && !node.sourceCodeLocation.endTag) return false;
  const attrs=exactAttrs(node,WIRE_ATTRIBUTES);
  if (!attrs || attrs['data-weact-photo'] !== '1') return false;
  const id=decimal(attrs['data-attachment']),version=decimal(attrs['data-version']);
  const uuid=attrs['data-uuid']!,sha=attrs['data-sha']!;
  if (id === null || version === null || !UUID.test(uuid) || !SHA.test(sha) || node.childNodes.length !== 2) return false;
  const [img,figcaption]=node.childNodes;
  if (!element(img,'img') || !element(figcaption,'figcaption')) return false;
  const image=exactAttrs(img,['src','alt']),text=caption(figcaption);
  if (!image || img.childNodes.length || !plain(image.alt,2000) || text === null) return false;
  return image.src === wireUrl({id,weactNextCms:1,uuid,version,sha},context);
}

/** Gallery grouping is editable only at the document root with 2–20 exact photo children. */
export function isEditorGallery(node:Node,context?:PhotoContext):boolean {
  if (!context || !element(node,'div') || node.parentNode?.nodeName !== '#document-fragment'
    || (node.sourceCodeLocation && !node.sourceCodeLocation.endTag)) return false;
  const attrs=exactAttrs(node,['data-weact-gallery']);
  return attrs?.['data-weact-gallery'] === '1' && node.childNodes.length >= 2 && node.childNodes.length <= 20
    && node.childNodes.every(child=>isEditorPhoto(child,context));
}

function blockAttrs(raw:string):PhotoIdentity | null {
  try {
    const value:unknown=JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const row=value as Record<string,unknown>;
    if (Object.keys(row).length !== BLOCK_ATTRIBUTES.length || BLOCK_ATTRIBUTES.some(k=>!Object.hasOwn(row,k))) return null;
    // Tokenize strings as complete tokens so quoted captions cannot impersonate attribute keys.
    const tokens=raw.match(/"(?:[^"\\]|\\.)*"|[{}:,]|[^\s{}:,"]+/gs);
    if (!tokens || tokens.length !== BLOCK_ATTRIBUTES.length*4+1 || tokens[0] !== '{' || tokens.at(-1) !== '}') return null;
    const seen=new Set<string>();
    for(let i=0;i<BLOCK_ATTRIBUTES.length;i++) {
      const key:unknown=JSON.parse(tokens[1+i*4]!);
      if (typeof key !== 'string' || !BLOCK_ATTRIBUTES.includes(key) || seen.has(key)
        || tokens[2+i*4] !== ':' || (i < BLOCK_ATTRIBUTES.length-1 && tokens[4+i*4] !== ',')) return null;
      if ((key === 'id' || key === 'version') && !/^[1-9][0-9]*$/.test(tokens[3+i*4]!)) return null;
      if (key === 'weactNextCms' && tokens[3+i*4] !== '1') return null;
      seen.add(key);
    }
    if (!positive(row.id) || row.weactNextCms !== 1 || !positive(row.version) || typeof row.uuid !== 'string'
      || !UUID.test(row.uuid) || typeof row.sha !== 'string' || !SHA.test(row.sha)) return null;
    return row as PhotoIdentity;
  } catch {return null;}
}
function wire(photo:Photo,src:string):string {
  return `<figure data-weact-photo="1" data-attachment="${photo.id}" data-uuid="${photo.uuid}" data-version="${photo.version}" data-sha="${photo.sha}"><img src="${escape(src)}" alt="${escape(photo.alt)}"><figcaption>${escape(photo.caption)}</figcaption></figure>`;
}
function nativeFigure(photo:Photo,src:string):string {
  return `<figure class="wp-block-image"><img src="${attributeEscape(src)}" alt="${attributeEscape(photo.alt)}" class="wp-image-${photo.id}" /><figcaption>${escape(photo.caption)}</figcaption></figure>`;
}
function newline(node:Node | undefined):boolean {
  return !!node && node.nodeName === '#text' && 'value' in node && node.value === '\n';
}

type Edit = {start:number;end:number;replacement:string};

function photoEdit(raw:string,nodes:Node[],index:number,context:PhotoContext):Edit | null {
  const open=nodes[index];
  if (!open || open.nodeName !== '#comment' || !('data' in open)) return null;
  const match=/^ wp:image (\{[\s\S]*\}) $/.exec(open.data);
  if (!match) return null;
  const photo=blockAttrs(match[1]!);
  const figure=nodes[index+2],close=nodes[index+4];
  if (!photo || !newline(nodes[index+1]) || !element(figure,'figure') || !newline(nodes[index+3])
    || !close || close.nodeName !== '#comment' || !('data' in close) || close.data !== ' /wp:image ') return null;
  const source=nativeUrl(photo,context),src=wireUrl(photo,context);
  const location=figure.sourceCodeLocation;
  if (!source || !src || !location?.endTag) return null;
  const figureAttrs=exactAttrs(figure,['class']);
  const [img,figcaption]=figure.childNodes;
  if (figureAttrs?.class !== 'wp-block-image' || figure.childNodes.length !== 2 || !element(img,'img') || !element(figcaption,'figcaption')) return null;
  const imageAttrs=exactAttrs(img,['src','alt','class']);
  const text=caption(figcaption);
  if (!imageAttrs || imageAttrs.src !== source || !plain(imageAttrs.alt,2000) || imageAttrs.class !== `wp-image-${photo.id}` || text === null) return null;
  const complete:Photo={...photo,alt:imageAttrs.alt!,caption:text};
  if (raw.slice(location.startOffset,location.endOffset) !== nativeFigure(complete,source)) return null;
  if (!open.sourceCodeLocation || !close.sourceCodeLocation) return null;
  return {start:open.sourceCodeLocation.startOffset,end:close.sourceCodeLocation.endOffset,replacement:wire(complete,src)};
}

function galleryEdit(raw:string,nodes:Node[],index:number,context:PhotoContext):Edit | null {
  const open=nodes[index];
  if (!open || open.nodeName !== '#comment' || !('data' in open) || open.data !== ' wp:gallery {"weactNextCms":1} ') return null;
  const figure=nodes[index+2],close=nodes[index+4];
  if (!newline(nodes[index+1]) || !element(figure,'figure') || !newline(nodes[index+3])
    || !close || close.nodeName !== '#comment' || !('data' in close) || close.data !== ' /wp:gallery ') return null;
  const attrs=exactAttrs(figure,['class']),location=figure.sourceCodeLocation;
  if (attrs?.class !== 'wp-block-gallery has-nested-images' || !location?.startTag || !location.endTag
    || raw.slice(location.startTag.startOffset,location.startTag.endOffset) !== '<figure class="wp-block-gallery has-nested-images">'
    || raw.slice(location.endTag.startOffset,location.endTag.endOffset) !== '</figure>'
    || figure.childNodes.length < 10 || figure.childNodes.length > 100 || figure.childNodes.length % 5 !== 0) return null;
  const children:Edit[]=[];
  let cursor=location.startTag.endOffset;
  for(let i=0;i<figure.childNodes.length;i+=5) {
    const child=photoEdit(raw,figure.childNodes,i,context);
    if (!child || child.start !== cursor) return null;
    children.push(child);cursor=child.end;
  }
  if (cursor !== location.endTag.startOffset || !open.sourceCodeLocation || !close.sourceCodeLocation) return null;
  return {start:open.sourceCodeLocation.startOffset,end:close.sourceCodeLocation.endOffset,
    replacement:'<div data-weact-gallery="1">'+children.map(child=>child.replacement).join('')+'</div>'};
}

/** Convert only marked canonical native image/gallery blocks. Unrecognized bytes stay untouched. */
export function convertNativePhotos(raw:string,context?:PhotoContext):string {
  if (!context) return raw;
  let malformed=false;
  const document=parseFragment(raw,{sourceCodeLocationInfo:true,onParseError:()=>{malformed=true;}});
  if (malformed) return raw;
  const edits:Edit[]=[];
  const nodes=document.childNodes;
  for(let i=0;i<nodes.length;i++) {
    const edit=galleryEdit(raw,nodes,i,context) ?? photoEdit(raw,nodes,i,context);
    if (!edit) continue;
    edits.push(edit);
    i+=4;
  }
  let output=raw;
  for(const edit of edits.reverse()) output=output.slice(0,edit.start)+edit.replacement+output.slice(edit.end);
  return output;
}
