import type {EditorDocument} from '@/contracts/cms';
import type {CmsMediaIdentity} from '@/contracts/media';
import type {BulkPublicationController,BulkPublicationErrorCode,BulkPublicationOptions,BulkPublicationProgress,BulkPublicationResult,BulkPublicationTarget} from '@/contracts/cms-bulk-publication';

export const BULK_PUBLICATION_TIMEOUT_MS=45000;
export const BULK_PUBLICATION_MAX_BYTES=13*1024*1024;
const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
const VERSION=/^sha256:[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const encoder=new TextEncoder();
class BulkError extends Error {constructor(readonly code:BulkPublicationErrorCode){super(code);}}
function fail(code:BulkPublicationErrorCode='SOURCE_UNAVAILABLE'):never {throw new BulkError(code);}
function record(v:unknown):Record<string,unknown> {if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype)fail();return v as Record<string,unknown>;}
function text(v:unknown,max:number):v is string {return typeof v==='string'&&v.isWellFormed()&&encoder.encode(v).length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);}
function owner(v:unknown):v is string {return typeof v==='string'&&/^wp:[1-9][0-9]{0,14}$/.test(v)&&Number.isSafeInteger(Number(v.slice(3)));}
function date(v:unknown):boolean {return v===null||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().replace('.000Z','Z')===v);}
function flags(v:unknown,keys:readonly string[]):Record<string,unknown>{const r=record(v);if(Object.keys(r).length!==keys.length||Object.keys(r).some(k=>!keys.includes(k))||keys.some(k=>typeof r[k]!=='boolean'))fail();return r;}
function media(v:unknown,resource:string,id:string,variant:'detail_960'|'card_320'):CmsMediaIdentity {
 const r=record(v),keys=['resource','id','attachment','uuid','version','sha','variant'];
 if(Object.keys(r).length!==keys.length||Object.keys(r).some(k=>!keys.includes(k))||r.resource!==resource||r.id!==id||r.variant!==variant||!Number.isSafeInteger(r.attachment)||(r.attachment as number)<1||!Number.isSafeInteger(r.version)||(r.version as number)<1||typeof r.uuid!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.uuid)||typeof r.sha!=='string'||!/^[a-f0-9]{64}$/.test(r.sha))fail();
 return {resource,id,attachment:r.attachment as number,uuid:r.uuid,version:r.version as number,sha:r.sha,variant};
}
function document(v:unknown,resource:string,id:string):EditorDocument {
 const r=record(v),ops=flags(r.operations,['view','create','edit','delete']),compat=record(r.compatibility);
 if(!owner(r.id)||r.id!==id||r.resource!==resource||r.source!=='wordpress'||r.sourceId!==Number(id.slice(3))||r.category!==resource.slice(8)||typeof r.version!=='string'||!VERSION.test(r.version)||!['draft','publish','private','pending','future','trash'].includes(r.status as string)||!text(r.title,40000)||!text(r.html,2*1024*1024)||!date(r.createdAt)||!date(r.modifiedAt)||!date(r.publishedAt)||(r.author!==null&&!text(r.author,800))||(r.publicId!==null&&(typeof r.publicId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.publicId)))||(r.publicUrl!==null&&!text(r.publicUrl,8000))||typeof compat.editable!=='boolean'||!Array.isArray(compat.warnings)||compat.warnings.length>100||compat.warnings.some(w=>!text(w,4000)))fail();
 const lifecycle=flags(r.lifecycle,['publish','unpublish']),visibility=flags(r.visibility,['private','draft','schedule','cancelSchedule']);
 if((lifecycle.publish&&r.status!=='draft')||(lifecycle.unpublish&&r.status!=='publish')||(visibility.private&&!['draft','publish'].includes(r.status as string))||(visibility.draft&&r.status!=='private')||(visibility.schedule&&r.status!=='draft')||(visibility.cancelSchedule&&r.status!=='future'))fail();
 const out={id,resource,source:'wordpress',sourceId:r.sourceId,publicId:r.publicId,title:r.title,status:r.status,version:r.version,category:r.category,author:r.author,createdAt:r.createdAt,modifiedAt:r.modifiedAt,publishedAt:r.publishedAt,publicUrl:r.publicUrl,html:r.html,operations:ops,compatibility:{editable:compat.editable,warnings:[...compat.warnings]},lifecycle,visibility} as EditorDocument;
 if(Object.hasOwn(r,'featuredPhoto')){
  if(r.featuredPhoto===null)out.featuredPhoto=null;
  else {const p=record(r.featuredPhoto),image=media(p.image,resource,id,'detail_960'),thumbnail=media(p.thumbnail,resource,id,'card_320');if(p.id!==image.attachment||thumbnail.attachment!==p.id||thumbnail.uuid!==image.uuid||thumbnail.version!==image.version||!Number.isInteger(p.width)||(p.width as number)<1||(p.width as number)>960||!Number.isInteger(p.height)||(p.height as number)<1||(p.height as number)>16384||!text(p.alt,8000)||!text(p.caption,16000))fail();out.featuredPhoto={id:p.id as number,image,thumbnail,width:p.width as number,height:p.height as number,alt:p.alt,caption:p.caption};}
 }
 return out;
}
function json(raw:string):unknown {
 const value=JSON.parse(raw),stack:Array<Set<string>|null>=[];
 for(let i=0;i<raw.length;i++){
  const c=raw[i];if(c==='{'||c==='['){stack.push(c==='{'?new Set():null);continue;}if(c==='}'||c===']'){stack.pop();continue;}if(c!=='"')continue;
  const start=i;for(i++;i<raw.length;i++){if(raw[i]==='\\'){i++;continue;}if(raw[i]==='"')break;}
  let after=i+1;while(/\s/.test(raw[after]??'')&&after<raw.length)after++;
  const keys=stack.at(-1);if(raw[after]===':'&&keys){const key=JSON.parse(raw.slice(start,i+1));if(keys.has(key))fail();keys.add(key);}
 }
 return value;
}
async function responseJson(response:Response,wait:<T>(p:Promise<T>)=>Promise<T>):Promise<unknown>{
 if(response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??''))fail();
 const length=response.headers.get('content-length');if(length!==null&&(!/^(0|[1-9][0-9]*)$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>BULK_PUBLICATION_MAX_BYTES))fail();
 if(!response.body)fail();const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try {for(;;){const part=await wait(reader.read());if(part.done)break;if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')fail();total+=part.value.length;if(total>BULK_PUBLICATION_MAX_BYTES)fail();chunks.push(part.value);}}
 finally{try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
 if(total===0||(length!==null&&Number(length)!==total))fail();const all=new Uint8Array(total);let at=0;for(const chunk of chunks){all.set(chunk,at);at+=chunk.length;}
 return json(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(all));
}
function error(response:Response,v:unknown):never {
 const expected:Partial<Record<number,BulkPublicationErrorCode>>={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'UNSUPPORTED_CONTENT'};
 let code=expected[response.status]??'SOURCE_UNAVAILABLE';
 if(response.status===503){try{if(record(record(v).error).code==='WRITE_DISABLED')code='WRITE_DISABLED';}catch{}}
 fail(code);
}
/** Sequential row CAS operations. Private retry payloads live only in this controller's memory. */
export function createBulkPublication(options:BulkPublicationOptions):BulkPublicationController {
 if(!RESOURCES.includes(options.resource)||!['publish','private'].includes(options.intent)||!Array.isArray(options.targets)||options.targets.length<1||options.targets.length>20||options.targets.some(t=>!t||!owner(t.id)||typeof t.version!=='string'||!VERSION.test(t.version)||!text(t.title,40000)||!['draft','publish'].includes(t.status))||new Set(options.targets.map(t=>t.id)).size!==options.targets.length)fail('INVALID_REQUEST');
 const resource=options.resource,intent=options.intent,rows:BulkPublicationProgress[]=options.targets.map(t=>({target:{id:t.id,version:t.version,title:t.title,status:t.status},state:'pending'}));
 const frozen=new Map<string,{path:string;body:string;before:Pick<EditorDocument,'publicId'|'version'|'title'>}>();let halted=false,busy=false,disposed=false,active:AbortController|null=null;
 const snapshot=():BulkPublicationResult=>({rows:rows.map(r=>({...r,target:{...r.target},...(r.summary?{summary:{...r.summary}}:{})})),halted});
 const emit=()=>{try{options.onProgress?.(snapshot());}catch{}};
 const stop=()=>{halted=true;frozen.clear();for(const row of rows)if(row.state==='pending'){row.state='skipped';row.errorCode='ABORTED';}};
 const perform=async(row:BulkPublicationProgress,signal:AbortSignal,retry:boolean)=>{
  row.state='running';delete row.errorCode;emit();let sent=false;
  const controller=new AbortController();active=controller;
  let reject!: (e:BulkError)=>void;const aborted=new Promise<never>((_,r)=>reject=r);
  const internal=()=>reject(new BulkError('ABORTED'));controller.signal.addEventListener('abort',internal,{once:true});
  const abort=(code:BulkPublicationErrorCode)=>{reject(new BulkError(code));controller.abort();};
  const external=()=>abort('ABORTED');signal.addEventListener('abort',external,{once:true});if(signal.aborted)external();
  const timer=setTimeout(()=>abort('TIMEOUT'),BULK_PUBLICATION_TIMEOUT_MS);
  const wait=<T>(p:Promise<T>)=>Promise.race([p,aborted]);
  const request=async(path:string,body?:string)=>{
   if(signal.aborted||controller.signal.aborted||disposed)fail('ABORTED');
   if(body!==undefined)sent=true;
   const response=await wait(fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body})}));
   // Native status is authoritative even when an error body is malformed or absent.
   if([400,401,403,404,409,422].includes(response.status))error(response,null);
   const value=await responseJson(response,wait);if(!response.ok)error(response,value);if(response.status!==200)fail();return value;
  };
  try {
   if(!retry){
    const before=document(await request('/api/cms/detail?'+new URLSearchParams({resource,id:row.target.id})),resource,row.target.id);
    if(before.version!==row.target.version||before.status!==row.target.status)fail('CONFLICT');
    if(!before.operations.view||!before.operations.edit||!before.compatibility.editable||(intent==='publish'?(before.status!=='draft'||before.lifecycle?.publish!==true):before.visibility?.private!==true))fail('FORBIDDEN');
    const mutationId=crypto.randomUUID();if(!UUID.test(mutationId))fail();
    const base={id:before.id,resource,version:before.version,intent,mutationId};
    const payload=intent==='publish'?{...base,title:before.title,html:before.html,category:before.category,...(Object.hasOwn(before,'featuredPhoto')?{featuredMedia:before.featuredPhoto?.image??null}:{})}:base;
    frozen.set(row.target.id,{path:intent==='publish'?'/api/cms/save':'/api/cms/visibility',body:JSON.stringify(payload),before:{publicId:before.publicId,version:before.version,title:before.title}});
   }
   const current=frozen.get(row.target.id);if(!current)fail('INVALID_REQUEST');
   const saved=document(await request(current.path,current.body),resource,row.target.id),before=current.before;
   if(saved.status!==intent||!saved.operations.view||saved.publicId===null||(before.publicId!==null&&saved.publicId!==before.publicId)||saved.version===before.version||saved.title!==(intent==='publish'?before.title.trim():before.title)||(intent==='private'&&saved.publicUrl!==null))fail();
   if(signal.aborted||controller.signal.aborted||disposed)fail('ABORTED');
   row.state='succeeded';row.summary={id:saved.id,version:saved.version,title:saved.title,status:intent};frozen.delete(row.target.id);
  }catch(e){
   const code=e instanceof BulkError?e.code:'SOURCE_UNAVAILABLE';row.errorCode=code;
   if(['AUTH_REQUIRED','FORBIDDEN','WRITE_DISABLED'].includes(code)){row.state='failed';stop();}
   else if(sent&&!['INVALID_REQUEST','NOT_FOUND','CONFLICT','UNSUPPORTED_CONTENT'].includes(code)){row.state='uncertain';}
   else {row.state='failed';frozen.delete(row.target.id);}
   if(signal.aborted||disposed){stop();if(sent)row.state='uncertain';}
  }finally{clearTimeout(timer);signal.removeEventListener('abort',external);controller.signal.removeEventListener('abort',internal);active=null;emit();}
 };
 return {
  snapshot,
  async run(signal){if(busy||halted||disposed)return snapshot();busy=true;try{for(const row of rows){if(row.state!=='pending')continue;if(signal.aborted){stop();emit();break;}await perform(row,signal,false);if(halted)break;}}finally{busy=false;}return snapshot();},
  async retry(id,signal){const row=rows.find(r=>r.target.id===id);if(busy||halted||disposed||signal.aborted||row?.state!=='uncertain'||!frozen.has(id))return snapshot();busy=true;try{await perform(row,signal,true);}finally{busy=false;}return snapshot();},
  dispose(){disposed=true;stop();active?.abort();emit();},
 };
}
