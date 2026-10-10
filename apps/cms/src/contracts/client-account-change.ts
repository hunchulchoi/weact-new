/** Input syntax only. Current account scope, reauthentication and CAS stay native.
 * Contains credentials: never include it in review DTOs, logs or browser storage. */
type ClientAccountChangeBase={version:string;mutationId:string;reauthPassword:string};
export type ClientAccountCreateInput=ClientAccountChangeBase&{operation:'create';login:string;password:string;displayName:string};
export type ClientAccountDeleteInput=ClientAccountChangeBase&{operation:'delete';targetId:number};
export type ClientAccountChangeInput=ClientAccountCreateInput|ClientAccountDeleteInput;
