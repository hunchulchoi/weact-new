import 'server-only';
import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import sanitizeHtml from 'sanitize-html';
import {resourceId} from './source-contract';
import {prepareForEditor} from './content-compatibility';
import {isEditorPhoto,type PhotoContext} from './cms-photo-body';
import {CmsSourceError} from './wordpress-source';
import {CMS_PREVIEW_MAX_HTML_BYTES,type CmsPreviewInput,type CmsPreviewPhoto} from '@/contracts/cms-preview';
type Node=DefaultTreeAdapterMap['node'];
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
const unsupported=()=>new CmsSourceError('UNSUPPORTED_CONTENT',422);
export function previewOwnerId(value:unknown):value is string{return typeof value==='string'&&/^wp:[1-9][0-9]{0,14}$/.test(value)&&Number.isSafeInteger(Number(value.slice(3)));}
export function previewInput(value:unknown):CmsPreviewInput{
 try{
  if(!value||typeof value!=='object'||Array.isArray(value)||![null,Object.prototype].includes(Object.getPrototypeOf(value)))throw invalid();
  const row=value as Record<string,unknown>,keys=['resource','version','title','html'];
  if(Reflect.ownKeys(row).length!==4||Reflect.ownKeys(row).some(key=>typeof key!=='string'||!keys.includes(key))||keys.some(key=>typeof row[key]!=='string'||!(row[key] as string).isWellFormed()))throw invalid();
  const resource=resourceId(row.resource),title=(row.title as string).trim();
  if(!/^sha256:[a-f0-9]{64}$/.test(row.version as string)||!title||Array.from(title).length>300||Buffer.byteLength(title)>1200||/[\u0000-\u001f\u007f<>]/.test(row.title as string)||/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(title)||Buffer.byteLength(row.html as string)>CMS_PREVIEW_MAX_HTML_BYTES)throw invalid();
  return {resource,version:row.version as string,title,html:row.html as string};
 }catch{throw invalid();}
}
function reference(node:Node,context:PhotoContext):string|null{
 if(!isEditorPhoto(node,context)||!('attrs'in node))return null;
 const attrs=Object.fromEntries(node.attrs.map(attr=>[attr.name,attr.value]));
 return JSON.stringify([attrs['data-attachment'],attrs['data-uuid'],attrs['data-version'],attrs['data-sha']]);
}
function parse(html:string){
 let malformed=false;const document=parseFragment(html,{sourceCodeLocationInfo:true,onParseError:()=>{malformed=true;}});
 const inspect=(node:Node)=>{
  if('tagName'in node&&!['br','hr','img'].includes(node.tagName)&&(!node.sourceCodeLocation?.startTag||!node.sourceCodeLocation.endTag))malformed=true;
  if('childNodes'in node)node.childNodes.forEach(inspect);
 };inspect(document);if(malformed)throw unsupported();return document;
}
/** Retain proof in server memory; it is not a media URL or a browser grant. */
export function previewHtml(input:string,canonical:string,context:PhotoContext):{html:string;references:string[];photos:CmsPreviewPhoto[]}{
 if(!input.isWellFormed()||!canonical.isWellFormed())throw unsupported();
 parse(canonical);parse(input);
 const original=prepareForEditor(canonical,context),prepared=prepareForEditor(input,context);
 if(!original.compatibility.editable||!prepared.compatibility.editable)throw unsupported();
 const allowed=new Set<string>(),references:string[]=[],photos:CmsPreviewPhoto[]=[],edits:{start:number;end:number;index:number}[]=[];
 const collect=(node:Node,permit:boolean)=>{
  const identity=reference(node,context);
  if(identity){
   if(permit)allowed.add(identity);
   else{
    if(!allowed.has(identity)||references.length>=1000)throw unsupported();references.push(identity);
    if(!('childNodes'in node))throw unsupported();const image=node.childNodes[0],location=image?.sourceCodeLocation;
    if(!location||!image||!('attrs'in image))throw unsupported();
    const [attachment,uuid,assetVersion,sha]=JSON.parse(identity) as [string,string,string,string],alt=image.attrs.find(attribute=>attribute.name==='alt')?.value;
    if(typeof alt!=='string')throw unsupported();const index=photos.length;
    photos.push({attachment:Number(attachment),uuid,assetVersion:Number(assetVersion),sha,index,alt});
    edits.push({start:location.startOffset,end:location.endOffset,index});
   }
  }
  if('childNodes'in node)node.childNodes.forEach(child=>collect(child,permit));
 };
 collect(parse(original.html),true);collect(parse(prepared.html),false);
 let html=prepared.html;for(const edit of edits.sort((a,b)=>b.start-a.start))html=html.slice(0,edit.start)+`<span data-weact-preview-photo="${edit.index}">사진 미리보기</span>`+html.slice(edit.end);
 html=sanitizeHtml(html,{
  allowedTags:['p','h2','h3','strong','b','em','i','u','s','a','br','ul','ol','li','blockquote','hr','table','tbody','tr','td','th','figure','figcaption','span','aside'],
  allowedAttributes:{td:['colspan','rowspan'],th:['colspan','rowspan'],span:['data-weact-preview-photo']},allowedSchemes:[],allowProtocolRelative:false,
 });
 if(Buffer.byteLength(html)>CMS_PREVIEW_MAX_HTML_BYTES)throw unsupported();
 return {html,references,photos};
}
