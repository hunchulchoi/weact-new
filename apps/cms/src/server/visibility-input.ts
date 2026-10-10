import 'server-only';
import {record} from './source-contract';
import {ownerId,revisionHash} from './restore-input';
import {CREATE_RESOURCES} from './create-input';
import type {EditorVisibilityInput} from '@/contracts/cms-visibility';
/** Syntax only: browser/server clock skew must not decide authoritative scheduling. */
export function utcSeconds(value:unknown):string {
 if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) || !Number.isFinite(Date.parse(value))
   || new Date(value).toISOString().replace('.000Z','Z')!==value)throw new Error('Invalid UTC seconds');
 return value;
}
export function visibilityInput(value:unknown):EditorVisibilityInput {
 const row=record(value),keys=['id','resource','version','intent','mutationId'];
 if(row.intent==='schedule')keys.push('scheduledAt');
 if(Object.getPrototypeOf(row)!==Object.prototype || Object.keys(row).length!==keys.length || Object.keys(row).some(key=>!keys.includes(key))
   || typeof row.resource!=='string' || !CREATE_RESOURCES.includes(row.resource as typeof CREATE_RESOURCES[number])
   || !['private','draft','schedule','cancelSchedule'].includes(row.intent as string)
   || typeof row.mutationId!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.mutationId))throw new Error('Invalid visibility input');
 const base={id:ownerId(row.id),resource:row.resource,version:revisionHash(row.version),intent:row.intent,mutationId:row.mutationId};
 return (row.intent==='schedule'?{...base,scheduledAt:utcSeconds(row.scheduledAt)}:base) as EditorVisibilityInput;
}
