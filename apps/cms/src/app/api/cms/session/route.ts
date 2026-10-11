import {createOwnedCmsSessionHandler} from '@/server/owned-cms-session-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createOwnedCmsSessionHandler({publicOrigin:origin,resolve:token=>ownedCmsSessionRuntime.resolve(token)}):null;
const methodNotAllowed=()=>Response.json({error:{code:'METHOD_NOT_ALLOWED'}},{status:405,headers:{Allow:'GET','Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive'}});
export async function GET(request:Request){return handle?handle(request):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive'}});}
export const HEAD=methodNotAllowed;
export const POST=methodNotAllowed;
export const PUT=methodNotAllowed;
export const PATCH=methodNotAllowed;
export const DELETE=methodNotAllowed;
export const OPTIONS=methodNotAllowed;
