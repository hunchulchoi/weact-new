import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import type {CmsCurrentMediaReceipt} from '@/contracts/media-selection-receipt';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
import {normalizeEditorMediaUrl} from './cms-editor-media-url';
import {EditorRequestError} from './editor/request-error';
const MAX=13*1024*1024;
type Tree=DefaultTreeAdapterMap['node'];
function fail():never{throw new EditorRequestError('SOURCE_UNAVAILABLE');}
function plain(v:unknown,max:number):v is string{return typeof v==='string'&&v.isWellFormed()&&new TextEncoder().encode(v).length<=max;}
function record(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))fail();return v as Record<string,unknown>;}
function keyFromSource(src:string,owner:{id:string;resource:string}):string{
 const normalized=normalizeEditorMediaUrl(src);if(!normalized)fail();const p=new URLSearchParams(normalized.split('?')[1]);if(p.get('id')!==owner.id||p.get('resource')!==owner.resource||p.get('variant')!=='detail_960')fail();return [p.get('attachment'),p.get('uuid'),p.get('version'),p.get('sha')].join(':');
}
function assetKey(value:unknown,owner:{id:string;resource:string}):string{
 const a=record(value),i=record(a.image),t=record(a.thumbnail);
 if(!exact(a,['id','alt','caption','width','height','thumbnail','image']))fail();
 if(!Number.isSafeInteger(a.id)||(a.id as number)<1||!plain(a.alt,8000)||!plain(a.caption,16000)||!Number.isSafeInteger(a.width)||!Number.isSafeInteger(a.height)||(a.width as number)<1||(a.width as number)>960||(a.height as number)<1||(a.height as number)>16384)fail();
 for(const [identity,variant] of [[i,'detail_960'],[t,'card_320']]as const){if(!exact(identity,['resource','id','attachment','uuid','version','sha','variant'])||identity.resource!==owner.resource||identity.id!==owner.id||identity.attachment!==a.id||identity.variant!==variant||!Number.isSafeInteger(identity.version)||(identity.version as number)<1||typeof identity.uuid!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(identity.uuid)||typeof identity.sha!=='string'||!/^[a-f0-9]{64}$/.test(identity.sha))fail();}
 if(i.uuid!==t.uuid||i.version!==t.version)fail();return [a.id,i.uuid,i.version,i.sha].join(':');
}
/** Parsing is inert: no DOM elements, image URLs, or links are inserted or fetched. */
export function conflictBody(html:string,owner:{id:string;resource:string}):{text:string;photos:Set<string>}{
 if(!plain(html,2*1024*1024))fail();const photos=new Set<string>(),parts:string[]=[];let nodes=0;
 function walk(node:Tree,depth:number){if(++nodes>100000||depth>100)fail();if(node.nodeName==='#text'&&'value'in node){parts.push(node.value);return;}if(!('tagName'in node)){if('childNodes'in node)node.childNodes.forEach(n=>walk(n,depth+1));return;}
  if(['script','style','iframe','object','template'].includes(node.tagName))fail();
  if(node.tagName==='img'){const attrs=Object.fromEntries(node.attrs.map(a=>[a.name,a.value]));photos.add(keyFromSource(attrs.src??'',owner));parts.push('\n사진: '+(attrs.alt||'대체 설명 없음')+'\n');return;}
  if(node.tagName==='br')parts.push('\n');node.childNodes.forEach(n=>walk(n,depth+1));if(['p','h2','h3','figcaption','tr','li','blockquote','figure','div','aside'].includes(node.tagName))parts.push('\n');if(['td','th'].includes(node.tagName))parts.push('\t');
 }
 walk(parseFragment(html),0);return {text:parts.join(''),photos};
}
function exact(value:Record<string,unknown>,keys:readonly string[]):boolean{return Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
type MediaOwner={id:string;resource:string;version:string};
function currentReceiptKey(value:unknown,owner:MediaOwner,now:number):string{
 const r=record(value),image=record(r.image);
 if(!exact(r,['resource','id','documentVersion','mutationId','expiresAt','image'])||r.resource!==owner.resource||r.id!==owner.id||r.documentVersion!==owner.version||typeof r.documentVersion!=='string'||!/^sha256:[a-f0-9]{64}$/.test(r.documentVersion)||typeof r.mutationId!=='string'||!UUID.test(r.mutationId)||!Number.isSafeInteger(r.expiresAt)||(r.expiresAt as number)<=now||(r.expiresAt as number)>now+30*60000)fail();
 if(!exact(image,['resource','id','attachment','uuid','version','sha','variant'])||image.resource!==owner.resource||image.id!==owner.id||image.variant!=='detail_960'||!Number.isSafeInteger(image.attachment)||(image.attachment as number)<1||!Number.isSafeInteger(image.version)||(image.version as number)<1||typeof image.uuid!=='string'||!UUID.test(image.uuid)||typeof image.sha!=='string'||!/^[a-f0-9]{64}$/.test(image.sha))fail();
 return keyFromSource('/api/cms/media?'+new URLSearchParams(Object.fromEntries(Object.entries(image).map(([key,v])=>[key,String(v)]))),owner);
}
/** Only exact, current query/result pairs from the uploader may add local eligibility. */
export function validateCurrentMediaReceipt(value:unknown,asset:unknown,owner:MediaOwner,now=Date.now()):CmsCurrentMediaReceipt|null{
 try{const r=record(value),q=record(r.query),result=record(r.result);
  if(!exact(r,['query','result'])||!exact(q,['resource','id','version','mutationId'])||!exact(result,['resource','id','mutationId','expiresAt','pending','asset'])||q.resource!==owner.resource||q.id!==owner.id||q.version!==owner.version||result.resource!==q.resource||result.id!==q.id||result.mutationId!==q.mutationId||result.pending!==true)fail();
  const key=assetKey(result.asset,owner);if(key!==assetKey(asset,owner))fail();
  const image=record(record(result.asset).image);
  const receipt:CmsCurrentMediaReceipt={resource:owner.resource,id:owner.id,documentVersion:owner.version,mutationId:q.mutationId as string,expiresAt:result.expiresAt as number,image:{resource:owner.resource,id:owner.id,attachment:image.attachment as number,uuid:image.uuid as string,version:image.version as number,sha:image.sha as string,variant:'detail_960'}};
  if(currentReceiptKey(receipt,owner,now)!==key)fail();Object.freeze(receipt.image);return Object.freeze(receipt);
 }catch{return null;}
}
function currentPhotoKeys(receipts:readonly CmsCurrentMediaReceipt[],owner:MediaOwner):Set<string>{const keys=new Set<string>();if(receipts.length>20)return keys;for(const receipt of receipts){try{keys.add(currentReceiptKey(receipt,owner,Date.now()));}catch{}}return keys;}
export function conflictMediaAllowed(asset:unknown,latest:EditorDocument,receipts:readonly CmsCurrentMediaReceipt[]=[]):boolean{try{return new Set([...latestPhotoKeys(latest),...currentPhotoKeys(receipts,latest)]).has(assetKey(asset,latest));}catch{return false;}}
function latestPhotoKeys(latest:EditorDocument):Set<string>{const keys=conflictBody(latest.html,latest).photos;if(latest.featuredPhoto)keys.add(assetKey(latest.featuredPhoto,latest));return keys;}
export function missingConflictPhotos(input:EditorSaveInput,latest:EditorDocument,receipts:readonly CmsCurrentMediaReceipt[]=[]):number{
 const approved=new Set([...latestPhotoKeys(latest),...currentPhotoKeys(receipts,latest)]),used=conflictBody(input.html,input).photos;
 if(input.featuredMedia){const media=input.featuredMedia;if(media.id!==input.id||media.resource!==input.resource||media.variant!=='detail_960')fail();used.add([media.attachment,media.uuid,media.version,media.sha].join(':'));}
 return [...used].filter(key=>!approved.has(key)).length;
}
export function conflictLatestValue(value:unknown,owner:Pick<EditorDocument,'id'|'resource'|'sourceId'|'publicId'|'category'|'editingScope'>):EditorDocument{
 const v=record(value),ops=record(v.operations),compat=record(v.compatibility);
 const required=['id','resource','source','sourceId','publicId','category','title','html','status','version','author','createdAt','modifiedAt','publishedAt','publicUrl','operations','compatibility'];
 const optional=['featuredPhoto','lifecycle','trash','visibility','scheduledAt','editingScope'];if(required.some(k=>!Object.hasOwn(v,k))||Reflect.ownKeys(v).some(k=>typeof k!=='string'||![...required,...optional].includes(k)))fail();
 if(Object.hasOwn(v,'editingScope') && v.editingScope!=='save-only' || owner.editingScope==='save-only' && v.editingScope!=='save-only')fail();
 if(v.editingScope==='save-only' && (!['draft','publish'].includes(v.status as string) || ops.create!==false || ops.delete!==false))fail();
 if(v.id!==owner.id||v.resource!==owner.resource||v.source!=='wordpress'||v.sourceId!==owner.sourceId||v.publicId!==owner.publicId||v.category!==owner.category||typeof v.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(v.version)||!plain(v.title,1200)||!plain(v.html,2*1024*1024)||!['draft','publish','private','future'].includes(v.status as string))fail();
 if(ops.view!==true||ops.edit!==true)throw new EditorRequestError('FORBIDDEN');if(Object.keys(compat).length!==2||!Object.hasOwn(compat,'warnings'))fail();if(compat.editable!==true||!Array.isArray(compat.warnings)||compat.warnings.length>20||compat.warnings.some(v=>!plain(v,2000)))throw new EditorRequestError('UNSUPPORTED_CONTENT');
 if(Object.keys(ops).length!==4||['view','edit','create','delete'].some(k=>typeof ops[k]!=='boolean'))fail();
 for(const field of ['createdAt','modifiedAt','publishedAt','scheduledAt']){const date=v[field];if(date===undefined&&field==='scheduledAt')continue;if(date!==null&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(date)||new Date(date).toISOString()!==date.replace('Z','.000Z')))fail();}
 if(v.author!==null&&!plain(v.author,800))fail();
 const knownUrl=v.status==='publish'?(v.category?(v.publicId?'https://weact-new.devfor.link/?content='+v.publicId:null):'https://weact-new.devfor.link/?view='+(v.resource==='stories.intro'?'stories':v.resource)):null;
 if(v.publicUrl!==null&&v.publicUrl!==knownUrl)fail();
 for(const [field,keys]of [['lifecycle',['publish','unpublish']],['trash',['trash','untrash']],['visibility',['private','draft','schedule','cancelSchedule']]]as const){if(Object.hasOwn(v,field)){const flag=record(v[field]);if(Object.keys(flag).length!==keys.length||keys.some(k=>typeof flag[k]!=='boolean'))fail();}}
 const story=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(v.resource as string);
 // A current receipt may revoke actions or change publication state; never retain an old action grant.
 const permitted:Record<string,Record<string,boolean>>={
  lifecycle:{publish:story&&v.status==='draft',unpublish:story&&v.status==='publish'},
  trash:{trash:story&&['draft','publish'].includes(v.status as string),untrash:false},
  visibility:{private:story&&['draft','publish'].includes(v.status as string),draft:story&&v.status==='private',schedule:story&&v.status==='draft',cancelSchedule:story&&v.status==='future'&&typeof v.scheduledAt==='string'},
 };
 for(const [field,flags]of Object.entries(permitted)){if(Object.hasOwn(v,field)){const current=record(v[field]);if(Object.entries(flags).some(([key,allowed])=>current[key]===true&&!allowed))fail();}}
 if(v.editingScope==='save-only')for(const field of ['lifecycle','trash','visibility']){if(Object.hasOwn(v,field) && Object.values(record(v[field])).some(value=>value!==false))fail();}
 const result=v as unknown as EditorDocument;conflictBody(result.html,result);if(result.featuredPhoto)assetKey(result.featuredPhoto,result);return result;
}
function rawJson(bytes:Uint8Array):unknown{
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(text),stack:Set<string>[]=[];
 for(let i=0;i<text.length;i++){if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}if(text[i]==='"'){const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}let next=i+1;while(/[ \t\r\n]/.test(text[next]??'x'))next++;if(text[next]===':'){const key=JSON.parse(text.slice(start,i+1)),keys=stack.at(-1);if(!keys||keys.has(key))fail();keys.add(key);}continue;}if(text[i]==='-'||/[0-9]/.test(text[i]??'')){const token=text.slice(i).match(/^-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/)?.[0];if(!token||!/^(?:0|[1-9][0-9]*)$/.test(token)||!Number.isSafeInteger(Number(token)))fail();i+=token.length-1;}}
 return value;
}
const cancelledBodies=new WeakSet<ReadableStream>();
function cancel(body:ReadableStream|null|undefined){if(!body||cancelledBodies.has(body))return;cancelledBodies.add(body);try{void body.cancel().catch(()=>{});}catch{}}
export async function readConflictDocument(owner:EditorDocument,caller:AbortSignal):Promise<EditorDocument>{
 if(owner.source!=='wordpress'||!/^wp:[1-9][0-9]*$/.test(owner.id))fail();const controller=new AbortController(),abort=()=>controller.abort();caller.addEventListener('abort',abort,{once:true});if(caller.aborted)abort();const timer=setTimeout(abort,10000);let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 let rejectAbort!:(e:EditorRequestError)=>void;const interrupted=new Promise<never>((_,reject)=>{rejectAbort=reject;}),reject=()=>rejectAbort(new EditorRequestError('SOURCE_UNAVAILABLE'));controller.signal.addEventListener('abort',reject,{once:true});
 const operation=(async()=>{if(controller.signal.aborted)fail();response=await fetch('/api/cms/detail?'+new URLSearchParams({resource:owner.resource,id:owner.id}),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});if(controller.signal.aborted)fail();const codes:Record<number,string>={401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'};if(response.status!==200)throw new EditorRequestError(codes[response.status]??'SOURCE_UNAVAILABLE');
  const encoding=response.headers.get('Content-Encoding')?.trim().toLowerCase(),length=response.headers.get('Content-Length');if(response.redirected||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??'')||encoding&&!['identity','gzip','br','deflate'].includes(encoding)||length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX)||!response.body)fail();
  reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;for(;;){const chunk=await Promise.race([reader.read(),interrupted]);if(controller.signal.aborted)fail();if(chunk.done)break;size+=chunk.value.byteLength;if(size>MAX||(!encoding||encoding==='identity')&&length!==null&&size>Number(length))fail();chunks.push(chunk.value.slice());}if((!encoding||encoding==='identity')&&length!==null&&size!==Number(length))fail();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return conflictLatestValue(rawJson(bytes),owner);
 })();
 try{return await Promise.race([operation,interrupted]);}catch(e){if(e instanceof EditorRequestError)throw e;return fail();}finally{clearTimeout(timer);caller.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',reject);if(reader){try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}else cancel(response?.body);if(controller.signal.aborted)void operation.catch(()=>{}).finally(()=>{if(!reader)cancel(response?.body);});}
}
