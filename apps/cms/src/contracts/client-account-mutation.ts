/** Current native account write receipt, never role or policy replacement authority. */
export type ClientAccountMutationResult={actorId:number;operation:'create'|'delete';targetId:number;version:string;mutationId:string;replayed:boolean};
export const CLIENT_ACCOUNT_MUTATION_MAX_BYTES=64*1024;
