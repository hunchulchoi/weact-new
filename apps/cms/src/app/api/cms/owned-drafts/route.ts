import {createOwnedCmsDraftMutationHandler} from '@/server/owned-cms-draft-mutation-http';
import {ownedCmsDraftMutationRuntime} from '@/server/owned-cms-draft-mutation-runtime';
import {createOwnedCmsDraftListHandler} from '@/server/owned-cms-draft-list-http';
import {ownedCmsDraftListRuntime} from '@/server/owned-cms-draft-list-runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createOwnedCmsDraftMutationHandler({publicOrigin:origin,mutate:(operation,id,input,token)=>ownedCmsDraftMutationRuntime.mutate(operation,id,input,token)}):null;
const listHandle=origin?createOwnedCmsDraftListHandler({publicOrigin:origin,list:(token,limit)=>ownedCmsDraftListRuntime.list(token,limit)}):null;
const methodNotAllowed=()=>Response.json({error:{code:'METHOD_NOT_ALLOWED'}},{status:405,headers:{Allow:'GET, POST','Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'}});
export async function GET(request:Request){return listHandle?listHandle(request):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'}});}
export async function POST(request:Request){return handle?handle(request,'create'):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});}
export const HEAD=methodNotAllowed;
export const PUT=methodNotAllowed;
export const PATCH=methodNotAllowed;
export const DELETE=methodNotAllowed;
export const OPTIONS=methodNotAllowed;
