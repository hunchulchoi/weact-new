import 'server-only';
import {parseFragment,serialize,type DefaultTreeAdapterMap} from 'parse5';
import {OwnedDraftHtmlPreviewRenderer} from '../infrastructure/owned-draft-html-preview-renderer';
type Node=DefaultTreeAdapterMap['node'];
export type OwnedPublicPhoto={ordinal:number;before:number;assetId:string;alt:string;caption:string};
/** Photo identities remain data. Authority is checked independently in PostgreSQL. */
export async function ownedPublicationPhotos(body:string):Promise<OwnedPublicPhoto[]>{
 const root=parseFragment(body),photos:OwnedPublicPhoto[]=[],prefix:DefaultTreeAdapterMap['childNode'][]=[];
 for(const node of root.childNodes){
  const children='childNodes' in node?node.childNodes:[];
  const figures='tagName' in node&&node.tagName==='div'&&node.attrs.some(a=>a.name==='data-owned-cms-gallery')?children:[node];
  for(const part of figures){if(!('tagName' in part)||part.tagName!=='figure'||!part.attrs.some(a=>a.name==='data-owned-cms-photo'&&a.value==='1'))continue;
   const assetId=part.attrs.find(a=>a.name==='data-asset-id')?.value;
   if(!assetId||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(assetId))throw new Error('Invalid photo identity');
   const image=part.childNodes.find(n=>'tagName' in n&&n.tagName==='img'),caption=part.childNodes.find(n=>'tagName' in n&&n.tagName==='figcaption');
   const text=(n:Node|undefined):string=>!n?'':'value' in n?n.value:'childNodes' in n?n.childNodes.map(text).join(''):'';
   const before=(await new OwnedDraftHtmlPreviewRenderer().render(serialize({...root,childNodes:prefix}))).document.content.length;
   photos.push({ordinal:photos.length,before,assetId,alt:image&&'attrs' in image?image.attrs.find(a=>a.name==='alt')?.value??'':'',caption:text(caption)});
   if(photos.length>50)throw new Error('Too many photos');
  }
  prefix.push(node);
 }
 return photos;
}
