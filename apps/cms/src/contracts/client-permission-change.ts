import type {ClientPermissionResourceId} from './client-permissions';
/** Stored booleans only. Native effective authorization is still authoritative. */
export type ClientPermissionBooleanOperations={view:boolean;create:boolean;edit:boolean;delete:boolean};
/** Password-free proposal for review. This does not authorize policy replacement. */
export type ClientPermissionPatch={
 version:string;
 targetId:number;
 policyVersion:1;
 resources:Record<ClientPermissionResourceId,ClientPermissionBooleanOperations>;
 accounts:{create:boolean;delete:boolean};
 mutationId:string;
};
/** Server-bound credential: never put this object in review, storage or logs. */
export type ClientPermissionChangeInput=ClientPermissionPatch&{reauthPassword:string};
