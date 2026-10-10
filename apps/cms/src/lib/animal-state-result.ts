import {ANIMAL_NOTE_KEYS,ANIMAL_PUBLIC_TABS,ANIMAL_STATES,type DomainAnimalDetail} from '@/contracts/domain-animals';
import {canChangeAnimalState,type AnimalStateMutationInput,type AnimalStateAuthority} from '@/contracts/domain-animal-state';
export function animalStateAuthority(value:unknown):AnimalStateAuthority{
 if(!value||typeof value!=='object'||Array.isArray(value)||Reflect.ownKeys(value).length!==2
  ||!Object.hasOwn(value,'adoption')||!Object.hasOwn(value,'application')
  ||typeof (value as AnimalStateAuthority).adoption!=='boolean'||typeof (value as AnimalStateAuthority).application!=='boolean')throw new Error('Invalid animal state authority');
 return {adoption:(value as AnimalStateAuthority).adoption,application:(value as AnimalStateAuthority).application};
}
/** Existing Animal::transition first-slice effect, used only for confirmation/proof. */
export function animalStateEffects(owner:Pick<DomainAnimalDetail,'adoption'|'application'>,input:Pick<AnimalStateMutationInput,'axis'|'value'>):Pick<DomainAnimalDetail,'adoption'|'application'>{
 if(input.axis!=='adoption'&&input.axis!=='application')throw new Error('Unsupported animal state axis');
 const adoption=input.axis==='adoption'?input.value as DomainAnimalDetail['adoption']:owner.adoption;
 const application=adoption==='adopted'?'closed':input.axis==='application'?input.value as DomainAnimalDetail['application']:owner.application;
 return {adoption,application};
}
export function animalStateResult(value:unknown,owner:DomainAnimalDetail,input:AnimalStateMutationInput):DomainAnimalDetail{
 const invalid=()=>new Error('Invalid animal state result');
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
 const v=value as Record<string,unknown>,effects=animalStateEffects(owner,input);
 const keys=['id','version','name','species','sex','protection','adoption','application','publication','isPublic','publicTab','updatedAt','canEdit','notes',...(Object.hasOwn(v,'canChangeState')?['canChangeState']:[])];
 if(Reflect.ownKeys(v).length!==keys.length||Reflect.ownKeys(v).some(key=>typeof key!=='string'||!keys.includes(key))||keys.some(key=>!Object.hasOwn(v,key)))throw invalid();
 if(v.id!==owner.id||v.version!==input.version+1||typeof v.canEdit!=='boolean'||v.canEdit!==owner.canEdit
  ||v.adoption!==effects.adoption||v.application!==effects.application||typeof v.updatedAt!=='string'
  ||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/.test(v.updatedAt))throw invalid();
 const date=new Date(v.updatedAt.slice(0,19)+'.000Z');if(!Number.isFinite(date.valueOf())||date.toISOString()!==v.updatedAt.slice(0,19)+'.000Z')throw invalid();
 for(const key of ['name','species','sex','protection','publication','isPublic'] as const)if(v[key]!==owner[key])throw invalid();
 const expectedTab=!owner.isPublic?null:owner.publicTab==='honorary'?'honorary':effects.adoption==='adopted'?'adopted':effects.application==='open'?'available':'preparing';
 if(v.publicTab!==expectedTab||v.publicTab!==null&&!(ANIMAL_PUBLIC_TABS as readonly unknown[]).includes(v.publicTab))throw invalid();
 for(const axis of ['protection','adoption','application','publication'] as const)if(!(ANIMAL_STATES[axis] as readonly unknown[]).includes(v[axis]))throw invalid();
 if(!v.notes||typeof v.notes!=='object'||Array.isArray(v.notes)||Reflect.ownKeys(v.notes).length!==ANIMAL_NOTE_KEYS.length||Reflect.ownKeys(v.notes).some(key=>typeof key!=='string'||!(ANIMAL_NOTE_KEYS as readonly string[]).includes(key)))throw invalid();
 const notes={} as DomainAnimalDetail['notes'];
 for(const key of ANIMAL_NOTE_KEYS){const item=(v.notes as Record<string,unknown>)[key];if(item!==owner.notes[key])throw invalid();notes[key]=item as string|null;}
 const authority=Object.hasOwn(v,'canChangeState')?animalStateAuthority(v.canChangeState):undefined;
 // Missing/revoked authority must be handled by the caller as a permission failure.
 return {id:owner.id,version:input.version+1,name:owner.name,species:owner.species,sex:owner.sex,protection:owner.protection,adoption:effects.adoption,application:effects.application,publication:owner.publication,isPublic:owner.isPublic,publicTab:expectedTab,updatedAt:v.updatedAt,canEdit:v.canEdit,notes,...(authority?{canChangeState:authority}:{})};
}
export function animalStateUnchanged(a:DomainAnimalDetail,b:DomainAnimalDetail):boolean{
 return (['id','version','name','species','sex','protection','adoption','application','publication','isPublic','publicTab','updatedAt','canEdit'] as const).every(key=>a[key]===b[key])
  &&ANIMAL_NOTE_KEYS.every(key=>a.notes[key]===b.notes[key])
  &&canChangeAnimalState(a.canChangeState,'adoption')===canChangeAnimalState(b.canChangeState,'adoption')
  &&canChangeAnimalState(a.canChangeState,'application')===canChangeAnimalState(b.canChangeState,'application');
}
/** Browser/server decoder rejects duplicate decoded keys and native integer aliases. */
export function animalStateJson(bytes:Uint8Array):unknown{
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(text),stack:Set<string>[]=[];
 for(let i=0;i<text.length;i++){
  if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}
  if(text[i]!=='"')continue;const start=i++;
  for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
  let next=i+1;while(next<text.length&&/\s/.test(text[next]!))next++;if(text[next]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1)) as string,keys=stack.at(-1);
  if(!keys||keys.has(key))throw new Error('Invalid animal state JSON');keys.add(key);
  if(key==='version'&&!/^[ \t\r\n]*(?:0|[1-9][0-9]*)[ \t\r\n]*(?=[,}])/.test(text.slice(next+1)))throw new Error('Invalid animal state JSON');
 }
 return value;
}
