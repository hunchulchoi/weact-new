import 'server-only';
import {createHash} from 'node:crypto';

export type PublicSearchIndexDocument={id:string;resource:string;title:string;summary:string;bodyText:string;publishedAt:string|null};
export type PublicSearchIndexChange={kind:'publish';document:PublicSearchIndexDocument}|{kind:'revoke'|'delete';id:string};
export type PublicSearchIndexPageLoader=(afterId:string|null,limit:number)=>Promise<readonly PublicSearchIndexDocument[]>;
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const MAX_DOCUMENTS=10_000,MAX_FIELD_BYTES=512*1024,MAX_DOCUMENT_BYTES=768*1024,MAX_SNAPSHOT_BYTES=64*1024*1024;
const MAX_BULK_BYTES=4*1024*1024,MAX_BULK_ITEMS=100,MAX_RESPONSE_BYTES=1024*1024,MAX_ATTEMPTS=3;
const encoder=new TextEncoder();
const MAX_SNAPSHOT_PAGE=10;
export class PublicSearchIndexWriteError extends Error{constructor(){super('Public search index write failed');this.name='PublicSearchIndexWriteError';}}
function fail():never{throw new PublicSearchIndexWriteError();}
function byteLength(value:string):number{if(!value.isWellFormed())return fail();return encoder.encode(value).byteLength;}
function validId(value:unknown):value is string{return typeof value==='string'&&/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(value);}
function validIndex(value:unknown):value is string{return typeof value==='string'&&/^weact-cms-search-[a-f0-9]{64}$/.test(value);}
function documentValue(value:unknown):PublicSearchIndexDocument{
 if(!value||typeof value!=='object'||Array.isArray(value))return fail();const row=value as Record<string,unknown>;
 if(Object.keys(row).sort().join(',')!=='bodyText,id,publishedAt,resource,summary,title'||!validId(row.id)||
  !['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','about','volunteer','donate'].includes(String(row.resource))||
  typeof row.title!=='string'||typeof row.summary!=='string'||typeof row.bodyText!=='string'||
  byteLength(row.title)>1200||byteLength(row.summary)>65_536||byteLength(row.bodyText)>MAX_FIELD_BYTES||
  !(row.publishedAt===null||typeof row.publishedAt==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(row.publishedAt)))return fail();
 if(encoder.encode(JSON.stringify(row)).byteLength>MAX_DOCUMENT_BYTES)return fail();return row as PublicSearchIndexDocument;
}
function records(values:readonly PublicSearchIndexDocument[]):PublicSearchIndexDocument[]{
 if(!Array.isArray(values)||values.length>MAX_DOCUMENTS)return fail();const checked=values.map(documentValue).sort((a,b)=>a.id.localeCompare(b.id)),ids=new Set<string>();let bytes=0;
 for(const item of checked){if(ids.has(item.id))return fail();ids.add(item.id);bytes+=encoder.encode(JSON.stringify(item)).byteLength;if(bytes>MAX_SNAPSHOT_BYTES)return fail();}return checked;
}
function endpoint(value:string):string{let url:URL;try{url=new URL(value);}catch{return fail();}if(url.protocol!=='http:'||url.hostname!=='opensearch-nori'||url.port!==''&&url.port!=='9200'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return fail();return url.origin;}
async function readJson(response:Response):Promise<Record<string,unknown>>{
 if(!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))return fail();const reader=response.body?.getReader();if(!reader)return fail();const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>MAX_RESPONSE_BYTES)return fail();chunks.push(next.value);}}catch{return fail();}finally{try{reader.releaseLock();}catch{/* Preserve a fixed error. */}}
 try{const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) as unknown;if(!value||typeof value!=='object'||Array.isArray(value))return fail();return value as Record<string,unknown>;}catch{return fail();}
}
function chunks(changes:readonly PublicSearchIndexChange[]):PublicSearchIndexChange[][]{
 const result:PublicSearchIndexChange[][]=[];let batch:PublicSearchIndexChange[]=[],bytes=0;
 for(const change of changes){const valid=change.kind==='publish'?{kind:'publish' as const,document:documentValue(change.document)}:change.kind==='revoke'||change.kind==='delete'?validId(change.id)?change:fail():fail();
  const action=valid.kind==='publish'?JSON.stringify({index:{_id:valid.document.id}})+'\n'+JSON.stringify(valid.document)+'\n':JSON.stringify({delete:{_id:valid.id}})+'\n',size=byteLength(action);
  if(size>MAX_BULK_BYTES)return fail();if(batch.length&&(batch.length>=MAX_BULK_ITEMS||bytes+size>MAX_BULK_BYTES)){result.push(batch);batch=[];bytes=0;}batch.push(valid);bytes+=size;
 }if(batch.length)result.push(batch);return result;
}
function ndjson(batch:readonly PublicSearchIndexChange[]):string{return batch.map(change=>change.kind==='publish'?JSON.stringify({index:{_id:change.document.id}})+'\n'+JSON.stringify(change.document):JSON.stringify({delete:{_id:change.id}})).join('\n')+'\n';}
function retryable(response:Response):boolean{return response.status===408||response.status===429||response.status>=500;}

/** Idempotent bulk writer for one concrete, versioned index; it never changes aliases. */
export class OpenSearchPublicIndexWriter{
 private readonly origin:string;
 constructor(private readonly fetcher:Fetcher=fetch,endpointUrl='http://opensearch-nori:9200'){this.origin=endpoint(endpointUrl);}
 static snapshotIndexName(documents:readonly PublicSearchIndexDocument[]):string{
  const checked=records(documents),canonical=JSON.stringify(checked);return 'weact-cms-search-'+createHash('sha256').update(canonical).digest('hex');
 }
 async writeSnapshot(indexName:string,documents:readonly PublicSearchIndexDocument[]):Promise<{index:string;documents:number;bytes:number}>{
  if(!validIndex(indexName)||!documents.length||indexName!==OpenSearchPublicIndexWriter.snapshotIndexName(documents))return fail();const checked=records(documents),changes=checked.map(document=>({kind:'publish' as const,document}));
  await this.writeChanges(indexName,changes);return{index:indexName,documents:checked.length,bytes:checked.reduce((sum,item)=>sum+encoder.encode(JSON.stringify(item)).byteLength,0)};
 }
 async writeSnapshotFromPages(loadPage:PublicSearchIndexPageLoader):Promise<{index:string;documents:number;bytes:number}>{
  if(typeof loadPage!=='function')return fail();const snapshot:PublicSearchIndexDocument[]=[];let afterId:string|null=null,totalBytes=0;
  for(let pageNumber=0;pageNumber<=MAX_DOCUMENTS/MAX_SNAPSHOT_PAGE;pageNumber++){
   let page:readonly PublicSearchIndexDocument[];try{page=await loadPage(afterId,MAX_SNAPSHOT_PAGE);}catch{return fail();}
   if(!Array.isArray(page)||page.length>MAX_SNAPSHOT_PAGE)return fail();if(page.length===0)break;
   const checked=records(page);if(checked.length!==page.length||checked.some(item=>afterId!==null&&item.id<=afterId))return fail();
   for(const item of checked){const bytes=encoder.encode(JSON.stringify(item)).byteLength;totalBytes+=bytes;if(totalBytes>MAX_SNAPSHOT_BYTES||snapshot.length>=MAX_DOCUMENTS)return fail();snapshot.push(item);}
   afterId=checked.at(-1)!.id;if(snapshot.length===MAX_DOCUMENTS){const extra=await loadPage(afterId,1);if(extra.length)return fail();break;}
  }
  const index=OpenSearchPublicIndexWriter.snapshotIndexName(snapshot),result=await this.writeSnapshot(index,snapshot);return{...result,bytes:totalBytes};
 }
 async writeChanges(indexName:string,changes:readonly PublicSearchIndexChange[]):Promise<{applied:number}>{
  if(!validIndex(indexName)||!Array.isArray(changes)||changes.length>MAX_DOCUMENTS)return fail();const batches=chunks(changes);for(const batch of batches)await this.writeBatch(indexName,batch);return{applied:changes.length};
 }
 private async writeBatch(indexName:string,batch:readonly PublicSearchIndexChange[]):Promise<void>{
  const body=ndjson(batch);if(byteLength(body)>MAX_BULK_BYTES)return fail();
  for(let attempt=1;attempt<=MAX_ATTEMPTS;attempt++){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5_000);let response:Response;
   try{response=await this.fetcher(`${this.origin}/${indexName}/_bulk?refresh=false`,{method:'POST',headers:{'Content-Type':'application/x-ndjson',Accept:'application/json'},body,cache:'no-store',redirect:'error',signal:controller.signal});}
   catch{clearTimeout(timer);controller.abort();if(attempt===MAX_ATTEMPTS)return fail();await new Promise(resolve=>setTimeout(resolve,50*attempt));continue;}
   if(retryable(response)){clearTimeout(timer);controller.abort();try{await response.body?.cancel();}catch{/* Retry same idempotent batch. */}if(attempt===MAX_ATTEMPTS)return fail();await new Promise(resolve=>setTimeout(resolve,50*attempt));continue;}
   if(response.status!==200||response.redirected){clearTimeout(timer);controller.abort();return fail();}
   let result:Record<string,unknown>;try{result=await readJson(response);}finally{clearTimeout(timer);controller.abort();}if(typeof result.errors!=='boolean'||!Array.isArray(result.items)||result.items.length!==batch.length)return fail();
   let retry=false;for(let index=0;index<batch.length;index++){
    const action=batch[index]!.kind==='publish'?'index':'delete',item=result.items[index];if(!item||typeof item!=='object'||Array.isArray(item))return fail();const entry=(item as Record<string,unknown>)[action];if(!entry||typeof entry!=='object'||Array.isArray(entry))return fail();const status=(entry as Record<string,unknown>).status;
    if(typeof status!=='number')return fail();if(status===429||status>=500){retry=true;break;}if(action==='delete'&&status===404)continue;if(!([200,201,202].includes(status)))return fail();
   }
   if(retry){if(attempt===MAX_ATTEMPTS)return fail();await new Promise(resolve=>setTimeout(resolve,50*attempt));continue;}if(result.errors)return fail();return;
  }
  return fail();
 }
}
