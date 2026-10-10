/** Read-only stored policy receipt, never an executable operation grant. */
export const CLIENT_PERMISSION_RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'] as const;
export type ClientPermissionResourceId=typeof CLIENT_PERMISSION_RESOURCES[number];
export type ClientPermissionState='allow'|'deny'|'unset'|'na';
export type ClientPermissionOperations={view:ClientPermissionState;create:ClientPermissionState;edit:ClientPermissionState;delete:ClientPermissionState};
export type ClientPermissionResource={id:ClientPermissionResourceId;label:string;type:'page'|'stories';operations:ClientPermissionOperations};
export type ClientPermissionClient={id:number;label:string;disabled:boolean;resources:{id:ClientPermissionResourceId;operations:ClientPermissionOperations}[];accounts:{create:boolean;delete:boolean}};
export type ClientPermissionsPage={actor:{id:number;label:string};version:string;canEdit:false;resources:ClientPermissionResource[];clients:ClientPermissionClient[]};
