import {ownedCmsDraftDeleteRequest} from '@/server/owned-cms-draft-delete-http';
import {createOwnedCmsDraftMutationHandler} from '@/server/owned-cms-draft-mutation-http';
import {createOwnedCmsDraftReadHandler} from '@/server/owned-cms-draft-read-http';
import {ownedCmsDraftMutationRuntime} from '@/server/owned-cms-draft-mutation-runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createOwnedCmsDraftMutationHandler({publicOrigin:origin,mutate:(operation,id,input,token)=>ownedCmsDraftMutationRuntime.mutate(operation,id,input,token)}):null;
const readHandle=origin?createOwnedCmsDraftReadHandler({publicOrigin:origin,read:(id,resource,token)=>ownedCmsDraftMutationRuntime.read(id,resource,token)}):null;
const methodNotAllowed=()=>Response.json({error:{code:'METHOD_NOT_ALLOWED'}},{status:405,headers:{Allow:'GET, PUT, DELETE','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return readHandle?readHandle(request,(await params).id):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});}
export async function PUT(request:Request,{params}:{params:Promise<{id:string}>}){return handle?handle(request,'update',(await params).id):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});}
export const HEAD=methodNotAllowed;
export const POST=methodNotAllowed;
export const PATCH=methodNotAllowed;
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){return ownedCmsDraftDeleteRequest(request,(await params).id);}
export const OPTIONS=methodNotAllowed;
