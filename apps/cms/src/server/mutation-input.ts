import 'server-only';
import {featuredIdentity} from './featured-media-value';
import { record, resourceId } from './source-contract';
import type { EditorSaveInput } from '@/contracts/cms';
export function mutationInput(value:unknown): EditorSaveInput & {mutationId:string} {
  const row=record(value);
  const keys=['id','resource','version','title','html','category','intent','mutationId'];
  if(Object.hasOwn(row,'featuredMedia'))keys.push('featuredMedia');
  if(Object.keys(row).length!==keys.length || Object.keys(row).some(k=>!keys.includes(k)))throw new Error();
  const resource=resourceId(row.resource);
  const category=resource.startsWith('stories.') && resource!=='stories.intro'?resource.slice(8):null;
  if(typeof row.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(row.id) || !Number.isSafeInteger(Number(row.id.slice(3)))
    || typeof row.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(row.version)
    || typeof row.title!=='string' || !row.title.trim() || [...row.title.trim()].length>300 || Buffer.byteLength(row.title.trim())>1200
    || typeof row.html!=='string' || Buffer.byteLength(row.html)>2097152 || row.category!==category
    || !['draft','save','publish','unpublish'].includes(row.intent as string)
    || typeof row.mutationId!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.mutationId))throw new Error();
  if(Object.hasOwn(row,'featuredMedia') && row.featuredMedia!==null)featuredIdentity(row.featuredMedia,{resource,id:row.id});
  // Do not forward actor, private credentials or editor-local change counters.
  return {...row,title:row.title.trim()} as EditorSaveInput & {mutationId:string};
}
