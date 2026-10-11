import 'server-only';
import type {PublicStoriesCategory} from '@/contracts/public-stories';
import {publicStoriesQuery} from './public-stories-value';

export type PublicRootQuery={kind:'home'}|{kind:'stories';category:PublicStoriesCategory;page:number};

/** Parse the legacy root query form without changing its public URL. */
export function publicRootQuery(value:unknown):PublicRootQuery{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw new Error('Invalid public root query');
 const keys=Reflect.ownKeys(value);
 if(keys.length===0)return {kind:'home'};
 if(keys.some(key=>typeof key!=='string'||!['view','tab','page'].includes(key)))throw new Error('Invalid public root query');
 const row=value as Record<string,unknown>;
 if(row.view!=='stories'||keys.length!==Object.keys(row).length||Object.keys(row).some(key=>!Object.hasOwn(row,key)))throw new Error('Invalid public root query');
 const tab=Object.hasOwn(row,'tab')?row.tab:'rescue',page=Object.hasOwn(row,'page')?row.page:'1';
 if(typeof tab!=='string'||typeof page!=='string')throw new Error('Invalid public root query');
 const query=publicStoriesQuery({category:tab,page:Number(page)});
 if(!/^[1-9][0-9]{0,4}$/.test(page)||Number(page)>10000)throw new Error('Invalid public root query');
 return {kind:'stories',...query};
}
