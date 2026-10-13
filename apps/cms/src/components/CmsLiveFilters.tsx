'use client';
import {useEffect,useRef,useTransition} from 'react';
import {useRouter} from 'next/navigation';
export type CmsFilterField={name:string;label:string;value:string;type?:'text'|'number';min?:number;max?:number;step?:number;options?:{value:string;label:string}[]};
/** GET navigation keeps server filtering and browser history in the same state. */
export function CmsLiveFilters({action,fields,hidden={},showLabels=false}:{action:string;fields:CmsFilterField[];hidden?:Record<string,string>;showLabels?:boolean}){
 const router=useRouter(),[pending,startTransition]=useTransition(),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),form=useRef<HTMLFormElement>(null),composing=useRef(false);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 useEffect(()=>{for(const field of fields){const element=form.current?.elements.namedItem(field.name);if((element instanceof HTMLInputElement||element instanceof HTMLSelectElement)&&document.activeElement!==element)element.value=field.value;}},[fields]);
 function navigate(delay:number){clearTimeout(timer.current);if(composing.current)return;const target=form.current;if(!target)return;for(const [minName,maxName] of [['min_age','max_age'],['min_weight','max_weight']]){const low=target.elements.namedItem(minName!),high=target.elements.namedItem(maxName!);if(low instanceof HTMLInputElement&&high instanceof HTMLInputElement)high.setCustomValidity(low.value!==''&&high.value!==''&&Number(low.value)>Number(high.value)?'최대값은 최소값 이상이어야 합니다.':'');}if(!target.checkValidity())return;const params=new URLSearchParams();new FormData(target).forEach((value,key)=>{if(typeof value==='string'&&value!==''){const input=target.elements.namedItem(key);params.set(key,input instanceof HTMLInputElement&&input.type==='number'?String(input.valueAsNumber):value);}});params.delete('page');params.delete('id');timer.current=setTimeout(()=>startTransition(()=>router.replace(action+'?'+params,{scroll:false})),delay);}
 return <form ref={form} action={action} className="cms-catalog-filters cms-live-filters" aria-busy={pending} onSubmit={event=>{event.preventDefault();navigate(0);}}>
  {Object.entries(hidden).map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}
  {fields.map(field=><label key={field.name}><span className={showLabels?undefined:'sr-only'}>{field.label}</span>{field.options?<select name={field.name} defaultValue={field.value} onChange={()=>navigate(0)} aria-label={field.label}>{field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>:<input type={field.type??'text'} min={field.min} max={field.max} step={field.step} name={field.name} defaultValue={field.value} placeholder={field.label} aria-label={field.label} maxLength={100} onChange={()=>navigate(350)} onCompositionStart={()=>{composing.current=true;clearTimeout(timer.current);}} onCompositionEnd={()=>{composing.current=false;navigate(350);}}/>}</label>)}
  <button className="button" type="submit">검색</button><span role="status" aria-live="polite">{pending?'조회 중…':''}</span>
 </form>;
}
