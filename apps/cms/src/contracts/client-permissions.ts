/** Read-only stored policy receipt, never an executable operation grant. */
export const CLIENT_PERMISSION_RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','adopt','popups','schedules'] as const;
export type ClientPermissionResourceId=typeof CLIENT_PERMISSION_RESOURCES[number];
export type ClientPermissionResourceType='page'|'stories'|'animals'|'management';
/** Exact tracked catalog only: public adoption filtering is not the private animal policy. */
export function clientPermissionResourceType(id:string):ClientPermissionResourceType{
 switch(id){
  case 'about':case 'volunteer':case 'donate':case 'stories.intro':return 'page';
  case 'stories.rescue':case 'stories.animal_updates':case 'stories.press':case 'stories.notice':case 'stories.report':return 'stories';
  case 'adopt':return 'animals';
  case 'popups':case 'schedules':return 'management';
  default:throw new Error('Invalid client permission resource');
 }
}
export function clientPermissionIsPage(id:string):boolean{return clientPermissionResourceType(id)==='page';}
export type ClientPermissionState='allow'|'deny'|'unset'|'na';
export type ClientPermissionOperations={view:ClientPermissionState;create:ClientPermissionState;edit:ClientPermissionState;delete:ClientPermissionState};
export type ClientPermissionResource={id:ClientPermissionResourceId;label:string;type:ClientPermissionResourceType;operations:ClientPermissionOperations};
export type ClientPermissionClient={id:number;label:string;disabled:boolean;resources:{id:ClientPermissionResourceId;operations:ClientPermissionOperations}[];accounts:{create:boolean;delete:boolean}};
export type ClientPermissionsPage={actor:{id:number;label:string};version:string;canEdit:false;resources:ClientPermissionResource[];clients:ClientPermissionClient[]};
