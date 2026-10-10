import 'server-only';
import {record} from './source-contract';
import {ownerId,revisionHash} from './restore-input';
import {CREATE_RESOURCES} from './create-input';
import type {EditorTrashInput} from '@/contracts/cms-trash';
export function trashInput(value:unknown):EditorTrashInput {
 const row=record(value),keys=['id','resource','version','mutationId'];
 if(Object.getPrototypeOf(row)!==Object.prototype || Object.keys(row).length!==keys.length || Object.keys(row).some(key=>!keys.includes(key))
   || typeof row.resource!=='string' || !CREATE_RESOURCES.includes(row.resource as typeof CREATE_RESOURCES[number])
   || typeof row.mutationId!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.mutationId))throw new Error('Invalid trash transition input');
 return {id:ownerId(row.id),resource:row.resource,version:revisionHash(row.version),mutationId:row.mutationId};
}
