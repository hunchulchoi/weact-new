import 'server-only';
import sanitizeHtml from 'sanitize-html';
import {record,textValue,resourceId} from './source-contract';
import {ownerId,revisionId,revisionHash} from './restore-input';
import {prepareForEditor} from './content-compatibility';
import type {RevisionPage,RevisionSummary,RevisionDetail} from '@/contracts/cms-revisions';
function date(value:unknown):string|null {
 if(value===null)return null;
 if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().replace('.000Z','Z')!==value)throw new Error('Invalid revision date');
 return value;
}
function status(value:unknown):'draft'|'publish'|null {
 if(value!==null && value!=='draft' && value!=='publish')throw new Error('Invalid revision state');
 return value;
}
function optionalBoolean(row:Record<string,unknown>,key:string):boolean {
 if(!Object.hasOwn(row,key))return false;
 if(typeof row[key]!=='boolean')throw new Error('Invalid revision permission');
 return row[key] as boolean;
}
export function revisionPageValue(value:unknown,id:string,allowWrite:boolean):RevisionPage {
 const row=record(value);ownerId(id);
 if(row.contentId!==id || !Array.isArray(row.items) || row.items.length>20)throw new Error('Invalid revision page');
 const version=Object.hasOwn(row,'version')?revisionHash(row.version):undefined;
 const canRestore=optionalBoolean(row,'canRestore') && version!==undefined && allowWrite;
 const items:RevisionSummary[]=row.items.map(value=>{
   const r=record(value),rid=revisionId(r.id);
   if(r.parentId!==Number(id.slice(3)))throw new Error('Invalid revision parent');
   const hash=Object.hasOwn(r,'revisionVersion')?revisionHash(r.revisionVersion):undefined;
   const state=Object.hasOwn(r,'status')?status(r.status):undefined;
   const restorable=optionalBoolean(r,'restorable') && canRestore && hash!==undefined && (state==='draft' || state==='publish');
   return {id:rid,parentId:r.parentId as number,title:textValue(r.title,10000),modifiedAt:date(r.modifiedAt),...(hash===undefined?{}:{revisionVersion:hash}),...(state===undefined?{}:{status:state}),restorable};
 });
 if(new Set(items.map(item=>item.id)).size!==items.length)throw new Error('Duplicate revision');
 return {contentId:id,items,...(version===undefined?{}:{version}),canRestore};
}
/** An inert preview has no media URLs, image nodes, links or editor identity attributes. */
export function revisionDetailValue(value:unknown,resource:string,id:string,rid:number,allowWrite:boolean):RevisionDetail {
 const row=record(value),keys=['contentId','resource','version','revisionId','revisionVersion','title','modifiedAt','status','html','featuredMediaId','photoCount','restorable'];
 if(Object.keys(row).length!==keys.length || Object.keys(row).some(key=>!keys.includes(key))
   || row.contentId!==ownerId(id) || resourceId(row.resource)!==resource || revisionId(row.revisionId)!==rid
   || typeof row.restorable!=='boolean' || typeof row.html!=='string' || !row.html.isWellFormed()
   || !Number.isSafeInteger(row.featuredMediaId) || (row.featuredMediaId as number)<0
   || !Number.isSafeInteger(row.photoCount) || (row.photoCount as number)<0 || (row.photoCount as number)>1000)throw new Error('Invalid revision detail');
 const state=status(row.status);if(state===null)throw new Error('Invalid managed revision state');
 const prepared=prepareForEditor(row.html,{resource,id});
 const html=sanitizeHtml(prepared.html,{
   allowedTags:['p','h1','h2','h3','h4','h5','h6','strong','b','em','i','u','s','a','br','ul','ol','li','blockquote','hr','table','tbody','thead','tfoot','tr','td','th','figure','figcaption','caption','div','span','pre','code'],
   allowedAttributes:{td:['colspan','rowspan'],th:['colspan','rowspan']},
   transformTags:{img:()=>({tagName:'span',attribs:{},text:'사진 (복원 시 다시 연결됩니다)'})},
 });
 return {contentId:id,resource,version:revisionHash(row.version),revisionId:rid,revisionVersion:revisionHash(row.revisionVersion),title:textValue(row.title,10000),modifiedAt:date(row.modifiedAt),status:state,html,featuredMediaId:row.featuredMediaId as number,photoCount:row.photoCount as number,restorable:allowWrite && row.restorable && prepared.compatibility.editable};
}
