/** Read-only native projection. Account delegation does not grant menu or policy editing. */
export type ClientAccountDelegation={create:boolean;delete:boolean};
export type ClientAccountProtection='self'|'last_account_manager';
export type ClientAccountSummary={id:number;label:string;disabled:boolean;delegation:ClientAccountDelegation;protectedReasons:ClientAccountProtection[]};
export type ClientAccountPage={actor:{id:number;label:string};version:string;canEdit:false;delegation:ClientAccountDelegation;clients:ClientAccountSummary[]};
export const MAX_CLIENT_ACCOUNTS=1000;
