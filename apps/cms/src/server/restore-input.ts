import 'server-only';
import {record,resourceId} from './source-contract';
import type {EditorRestoreInput} from '@/contracts/cms-revisions';
export function ownerId(value:unknown):string {
 if(typeof value!=='string' || !/^wp:[1-9][0-9]{0,15}$/.test(value) || !Number.isSafeInteger(Number(value.slice(3))))throw new Error('Invalid owner identity');
 return value;
}
export function revisionId(value:unknown):number {
 if(!Number.isSafeInteger(value) || (value as number)<1)throw new Error('Invalid revision identity');
 return value as number;
}
export function revisionHash(value:unknown):string {
 if(typeof value!=='string' || !/^sha256:[a-f0-9]{64}$/.test(value))throw new Error('Invalid revision version');
 return value;
}
export function restoreInput(value:unknown):EditorRestoreInput {
 const row=record(value),keys=['id','resource','version','revisionId','revisionVersion','mutationId'];
 if(Object.keys(row).length!==keys.length || Object.keys(row).some(key=>!keys.includes(key))
   || typeof row.mutationId!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.mutationId))throw new Error('Invalid restore input');
 return {id:ownerId(row.id),resource:resourceId(row.resource),version:revisionHash(row.version),revisionId:revisionId(row.revisionId),revisionVersion:revisionHash(row.revisionVersion),mutationId:row.mutationId};
}
