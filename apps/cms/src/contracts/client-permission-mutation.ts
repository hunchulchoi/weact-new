import type {ClientPermissionResourceId} from './client-permissions';
/** Current native write receipt, not reusable authority to change another policy. */
export type ClientPermissionMutationChange={resource:ClientPermissionResourceId|'accounts';operation:'view'|'create'|'edit'|'delete';before:'allow'|'deny'|'unset';after:'allow'|'deny'};
export type ClientPermissionMutationResult={actorId:number;targetId:number;version:string;mutationId:string;changes:ClientPermissionMutationChange[];replayed:boolean};
export const CLIENT_PERMISSION_MUTATION_MAX_BYTES=64*1024;
