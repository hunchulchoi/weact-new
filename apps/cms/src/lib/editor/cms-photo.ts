import { Node, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { CmsMediaLibraryItem } from '@/contracts/media-library';
import { normalizeEditorMediaUrl } from '@/lib/cms-editor-media-url';

export type CmsPhotoAttrs = {attachment:number;uuid:string;version:number;sha:string;src:string;alt:string;caption:string};
const positive = (value:unknown):value is number => Number.isSafeInteger(value) && (value as number)>0;
export const isCmsPhotoPlainText = (value:unknown,max:number):value is string => typeof value==='string' && value.length<=max && value.isWellFormed()
  && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value) && !/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(value);
export function isCmsPhotoAttrs(attrs:CmsPhotoAttrs):boolean {
  if (!positive(attrs.attachment) || !positive(attrs.version) || !isCmsPhotoPlainText(attrs.alt,2000) || !isCmsPhotoPlainText(attrs.caption,4000)
    || !normalizeEditorMediaUrl(attrs.src)) return false;
  const query=new URLSearchParams(attrs.src.split('?')[1]);
  return query.get('attachment')===String(attrs.attachment) && query.get('uuid')===attrs.uuid
    && query.get('version')===String(attrs.version) && query.get('sha')===attrs.sha && query.get('variant')==='detail_960';
}
/** A browser-safe identity is bound to the selected document before any insertion. */
export function cmsPhotoAttrsFromAsset(asset:CmsMediaLibraryItem,owner:{resource:string;id:string}):CmsPhotoAttrs {
  const image=asset?.image,thumb=asset?.thumbnail;
  if (!image || !thumb || !positive(asset.id) || image.attachment!==asset.id || thumb.attachment!==asset.id
    || image.resource!==owner.resource || image.id!==owner.id || thumb.resource!==owner.resource || thumb.id!==owner.id
    || image.variant!=='detail_960' || thumb.variant!=='card_320' || image.uuid!==thumb.uuid || image.version!==thumb.version) throw new Error('사진 identity가 일치하지 않습니다.');
  const src='/api/cms/media?'+new URLSearchParams({resource:image.resource,id:image.id,attachment:String(image.attachment),uuid:image.uuid,version:String(image.version),sha:image.sha,variant:image.variant});
  const thumbSrc='/api/cms/media?'+new URLSearchParams({resource:thumb.resource,id:thumb.id,attachment:String(thumb.attachment),uuid:thumb.uuid,version:String(thumb.version),sha:thumb.sha,variant:thumb.variant});
  const attrs={attachment:asset.id,uuid:image.uuid,version:image.version,sha:image.sha,src,alt:asset.alt,caption:asset.caption};
  if (!isCmsPhotoAttrs(attrs) || !normalizeEditorMediaUrl(thumbSrc)) throw new Error('사진 형식을 확인할 수 없습니다.');
  return attrs;
}
function exact(element:Element,names:string[]):boolean {
  return element.attributes.length===names.length && names.every(name=>element.hasAttribute(name));
}
export function parseCmsPhoto(element:HTMLElement):CmsPhotoAttrs|false {
  if (!exact(element,['data-weact-photo','data-attachment','data-uuid','data-version','data-sha']) || element.dataset.weactPhoto!=='1'
    || element.children.length!==2 || [...element.childNodes].some(n=>n.nodeType===3 && n.textContent?.trim())) return false;
  const img=element.children[0]!,caption=element.children[1]!;
  if (img.tagName!=='IMG' || caption.tagName!=='FIGCAPTION' || !exact(img,['src','alt']) || caption.attributes.length || caption.children.length) return false;
  const attachment=element.dataset.attachment!,version=element.dataset.version!;
  if (!/^[1-9][0-9]*$/.test(attachment) || !/^[1-9][0-9]*$/.test(version)) return false;
  const attrs={attachment:Number(attachment),uuid:element.dataset.uuid!,version:Number(version),sha:element.dataset.sha!,src:img.getAttribute('src')!,alt:img.getAttribute('alt')!,caption:caption.textContent??''};
  return isCmsPhotoAttrs(attrs)?attrs:false;
}
export const CmsPhoto = Node.create({
  name:'cmsPhoto',group:'block',atom:true,selectable:true,draggable:true,
  addAttributes(){return Object.fromEntries(['attachment','uuid','version','sha','src','alt','caption'].map(key=>[key,{default:null,rendered:false}]));},
  parseHTML(){return [{tag:'figure[data-weact-photo]',getAttrs:element=>parseCmsPhoto(element as HTMLElement)}];},
  renderHTML({node}){
    const a=node.attrs as CmsPhotoAttrs;
    if (!isCmsPhotoAttrs(a)) throw new Error('사진 형식을 확인할 수 없습니다.');
    return ['figure',{'data-weact-photo':'1','data-attachment':String(a.attachment),'data-uuid':a.uuid,'data-version':String(a.version),'data-sha':a.sha},['img',{src:a.src,alt:a.alt}],['figcaption',{},a.caption]];
  },
});
/** Move the selected top-level atom across one adjacent block, keeping all prose. */
export function moveCmsPhoto(editor:Editor,direction:-1|1):boolean {
  const {selection,doc}=editor.state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name!=='cmsPhoto' || selection.$from.depth!==0) return false;
  const index=selection.$from.index(),neighbor=doc.maybeChild(index+direction);
  if (!neighbor) return false;
  const start=direction===-1?selection.from-neighbor.nodeSize:selection.from;
  const end=direction===-1?selection.to:selection.to+neighbor.nodeSize;
  const nodes=direction===-1?[selection.node,neighbor]:[neighbor,selection.node];
  const tr=editor.state.tr.replaceWith(start,end,nodes);
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,direction===-1?start:start+neighbor.nodeSize)));
  return true;
}
