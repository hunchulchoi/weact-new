import {Node} from '@tiptap/core';
import type {DOMOutputSpec} from '@tiptap/pm/model';
import {OWNED_CMS_MEDIA_VARIANTS,type OwnedCmsMediaVariant} from '@/contracts/owned-cms-media';

export type OwnedCmsPhotoVariant={sha256:string;width:number;height:number;byteSize:number};
export type OwnedCmsPhotoAttrs={assetId:string;assetVersion:1;variants:Record<OwnedCmsMediaVariant,OwnedCmsPhotoVariant>;alt:string;caption:string};
export type OwnedCmsMediaUploadResult={assetId:string;assetVersion:1;processingStatus:'ready';rightsStatus:'pending';replayed:boolean;variants:Record<OwnedCmsMediaVariant,OwnedCmsPhotoVariant>};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const WIDTHS:Record<OwnedCmsMediaVariant,number>={card_320:320,card_640:640,detail_960:960,detail_1600:1600};

function record(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value);}
function plainText(value:unknown,max:number):value is string{return typeof value==='string'&&value.length<=max&&value.isWellFormed()&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value);}
export function ownedCmsUploadResult(value:unknown):OwnedCmsMediaUploadResult|null{
 if(!record(value)||Object.keys(value).sort().join(',')!=='assetId,assetVersion,processingStatus,replayed,rightsStatus,variants'
   ||typeof value.assetId!=='string'||!UUID.test(value.assetId)||value.assetVersion!==1||value.processingStatus!=='ready'||value.rightsStatus!=='pending'||typeof value.replayed!=='boolean'||!record(value.variants)
   ||Object.keys(value.variants).sort().join(',')!==[...OWNED_CMS_MEDIA_VARIANTS].sort().join(','))return null;
 const variants={} as Record<OwnedCmsMediaVariant,OwnedCmsPhotoVariant>;
 for(const name of OWNED_CMS_MEDIA_VARIANTS){const row=value.variants[name];if(!record(row)||Object.keys(row).sort().join(',')!=='byteSize,height,sha256,width'
   ||typeof row.sha256!=='string'||!SHA.test(row.sha256)||!Number.isSafeInteger(row.width)||!Number.isSafeInteger(row.height)||!Number.isSafeInteger(row.byteSize)
   ||(row.width as number)<1||(row.width as number)>WIDTHS[name]||(row.height as number)<1||(row.height as number)>10000||(row.byteSize as number)<1||(row.byteSize as number)>20*1024*1024)return null;
  variants[name]={sha256:row.sha256,width:row.width as number,height:row.height as number,byteSize:row.byteSize as number};
 }
 return {assetId:value.assetId,assetVersion:1,processingStatus:'ready',rightsStatus:'pending',replayed:value.replayed,variants};
}
export function ownedCmsPhotoAttrs(value:unknown):OwnedCmsPhotoAttrs|null{
 const result=ownedCmsUploadResult(value);return result?{assetId:result.assetId,assetVersion:1,variants:result.variants,alt:'',caption:''}:null;
}
function photo(value:unknown):value is OwnedCmsPhotoAttrs{
 if(!record(value)||Object.keys(value).sort().join(',')!=='alt,assetId,assetVersion,caption,variants'||typeof value.assetId!=='string'||!UUID.test(value.assetId)||value.assetVersion!==1||!plainText(value.alt,2000)||!plainText(value.caption,4000)||!record(value.variants))return false;
 const variants=value.variants as Record<string,unknown>;
 return OWNED_CMS_MEDIA_VARIANTS.every(name=>{const v=variants[name];return record(v)&&Object.keys(v).sort().join(',')==='byteSize,height,sha256,width'&&typeof v.sha256==='string'&&SHA.test(v.sha256)&&Number.isSafeInteger(v.width)&&(v.width as number)>0&&(v.width as number)<=WIDTHS[name]&&Number.isSafeInteger(v.height)&&(v.height as number)>0&&(v.height as number)<=10000&&Number.isSafeInteger(v.byteSize)&&(v.byteSize as number)>0&&(v.byteSize as number)<=20*1024*1024;});
}
export function isOwnedCmsPhotoAttrs(value:unknown):value is OwnedCmsPhotoAttrs{return photo(value);}
export function ownedCmsMediaUrl(assetId:string,variant:OwnedCmsMediaVariant,sha:string):string{
 return `/api/cms/owned-media/${assetId}?${new URLSearchParams({variant,sha})}`;
}
function parse(element:HTMLElement):OwnedCmsPhotoAttrs|false{
 if(element.attributes.length!==4||element.dataset.ownedCmsPhoto!=='1'||!element.dataset.assetId||!element.dataset.assetVersion||!element.dataset.variants||element.children.length!==2)return false;
 const [image,caption]=[element.children[0],element.children[1]];if(image?.tagName!=='IMG'||caption?.tagName!=='FIGCAPTION'||image.attributes.length!==4||!image.hasAttribute('src')||!image.hasAttribute('srcset')||!image.hasAttribute('sizes')||!image.hasAttribute('alt')||caption.children.length||caption.attributes.length)return false;
 try{const value={assetId:element.dataset.assetId,assetVersion:Number(element.dataset.assetVersion) as 1,variants:JSON.parse(element.dataset.variants),alt:image.getAttribute('alt')!,caption:caption.textContent??''};if(!photo(value))return false;
  const expected=ownedCmsMediaUrl(value.assetId,'detail_960',value.variants.detail_960.sha256),expectedSet=(['card_320','card_640','detail_960','detail_1600'] as const).map(name=>`${ownedCmsMediaUrl(value.assetId,name,value.variants[name].sha256)} ${value.variants[name].width}w`).join(', ');
  return image.getAttribute('src')===expected&&image.getAttribute('srcset')===expectedSet&&image.getAttribute('sizes')==='(max-width: 760px) 100vw, 760px'?value:false;
 }catch{return false;}
}

export const OwnedCmsPhoto=Node.create({
 name:'ownedCmsPhoto',group:'block',atom:true,selectable:true,draggable:true,
 addAttributes(){return {assetId:{default:null,rendered:false},assetVersion:{default:null,rendered:false},variants:{default:null,rendered:false},alt:{default:'',rendered:false},caption:{default:'',rendered:false}};},
 parseHTML(){return [{tag:'figure[data-owned-cms-photo]',getAttrs:element=>parse(element as HTMLElement)}];},
 renderHTML({node}):DOMOutputSpec{
  const attrs=node.attrs as OwnedCmsPhotoAttrs;if(!photo(attrs))throw new Error('업로드 사진 형식을 확인할 수 없습니다.');
  const src=ownedCmsMediaUrl(attrs.assetId,'detail_960',attrs.variants.detail_960.sha256);
  const srcset=(['card_320','card_640','detail_960','detail_1600'] as const).map(name=>`${ownedCmsMediaUrl(attrs.assetId,name,attrs.variants[name].sha256)} ${attrs.variants[name].width}w`).join(', ');
  return ['figure',{'data-owned-cms-photo':'1','data-asset-id':attrs.assetId,'data-asset-version':'1','data-variants':JSON.stringify(attrs.variants)},['img',{src,srcset,sizes:'(max-width: 760px) 100vw, 760px',alt:attrs.alt}],['figcaption',{},attrs.caption]];
 },
});
