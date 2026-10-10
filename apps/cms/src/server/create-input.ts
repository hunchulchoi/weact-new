import 'server-only';
import { record } from './source-contract';
import type { EditorCreateInput } from '@/contracts/cms-create';

export const CREATE_RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'] as const;
export function createInput(value:unknown):EditorCreateInput {
  const row=record(value),keys=['resource','title','category','mutationId'];
  if(Object.keys(row).length!==keys.length || Object.keys(row).some(key=>!keys.includes(key))
    || typeof row.resource!=='string' || !CREATE_RESOURCES.includes(row.resource as typeof CREATE_RESOURCES[number])
    || row.category!==row.resource.slice(8)
    || typeof row.title!=='string' || !row.title.isWellFormed() || /[\u0000-\u001f\u007f<>]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(row.title)
    || typeof row.mutationId!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.mutationId))throw new Error('Invalid creation input');
  const title=row.title.trim();
  if(!title || [...title].length>300 || Buffer.byteLength(title,'utf8')>1200)throw new Error('Invalid creation title');
  return {resource:row.resource as EditorCreateInput['resource'],title,category:row.category as EditorCreateInput['category'],mutationId:row.mutationId};
}
