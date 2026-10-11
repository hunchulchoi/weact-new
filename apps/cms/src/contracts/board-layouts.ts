/** Browser-safe current layout contract; grants and source version remain native. */
export const BOARD_LAYOUT_RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'] as const;
export type BoardLayoutResource=typeof BOARD_LAYOUT_RESOURCES[number];
export type BoardLayout='gallery'|'board'|'feed';
export const BOARD_LAYOUT_NAMES:Record<BoardLayout,string>={gallery:'갤러리형',board:'게시판형',feed:'피드형'};
export type BoardLayoutsPage={actor:{id:string;label:string};version:string;writesEnabled:boolean;tabs:{resource:BoardLayoutResource;label:string;layout:BoardLayout;canEdit:boolean}[]};
export type BoardLayoutSaveInput={resource:BoardLayoutResource;layout:BoardLayout;version:string;mutationId:string};
export const BOARD_LAYOUTS_MAX_BYTES=32768;
function invalid():never{throw new Error('Invalid board layouts');}
function object(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype)invalid();
 const own=Reflect.ownKeys(v);if(own.length!==keys.length||own.some(k=>typeof k!=='string'||!keys.includes(k)))invalid();
 const descriptors=Object.getOwnPropertyDescriptors(v);if(keys.some(k=>!Object.hasOwn(descriptors[k],'value')))invalid();return v as Record<string,unknown>;
}
function label(v:unknown,required=false):string{if(typeof v!=='string'||v.length>500||!v.isWellFormed()||Array.from(v).length>250||new TextEncoder().encode(v).byteLength>1000||/[\u0000-\u001f\u007f]/.test(v)||required&&v.length===0)invalid();return v;}
function version(v:unknown):string{if(typeof v!=='string'||!/^sha256:[a-f0-9]{64}$/.test(v))invalid();return v;}
function layout(v:unknown):BoardLayout{if(v!=='gallery'&&v!=='board'&&v!=='feed')invalid();return v;}
/** Return fresh exact data objects, never caller-owned references or inferred defaults. */
export function boardLayoutsValue(value:unknown):BoardLayoutsPage{
 try{
  const row=object(value,['actor','version','writesEnabled','tabs']),actor=object(row.actor,['id','label']);
  if(typeof actor.id!=='string'||!actor.id||!actor.id.isWellFormed()||Array.from(actor.id).length>128||new TextEncoder().encode(actor.id).length>512||/[\u0000-\u001f\u007f]/.test(actor.id)||typeof row.writesEnabled!=='boolean'||!Array.isArray(row.tabs)||row.tabs.length!==5||Reflect.ownKeys(row.tabs).length!==6)invalid();
  const tabs=row.tabs.map((value,i)=>{const tab=object(value,['resource','label','layout','canEdit']);if(tab.resource!==BOARD_LAYOUT_RESOURCES[i]||typeof tab.canEdit!=='boolean')invalid();return {resource:BOARD_LAYOUT_RESOURCES[i],label:label(tab.label,true),layout:layout(tab.layout),canEdit:tab.canEdit};});
  return {actor:{id:actor.id,label:label(actor.label)},version:version(row.version),writesEnabled:row.writesEnabled,tabs};
 }catch{invalid();}
}
export function boardLayoutSaveInput(value:unknown):BoardLayoutSaveInput{
 try{const row=object(value,['resource','layout','version','mutationId']);if(typeof row.resource!=='string'||!BOARD_LAYOUT_RESOURCES.includes(row.resource as BoardLayoutResource)||typeof row.mutationId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.mutationId))invalid();return {resource:row.resource as BoardLayoutResource,layout:layout(row.layout),version:version(row.version),mutationId:row.mutationId};}catch{invalid();}
}
