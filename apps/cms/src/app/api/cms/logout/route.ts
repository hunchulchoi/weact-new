import {createOwnedCmsLogoutHandler} from '@/server/owned-cms-logout-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createOwnedCmsLogoutHandler({publicOrigin:origin,revoke:token=>ownedCmsSessionRuntime.revoke(token)}):null;
const methodNotAllowed=()=>new Response(null,{status:405,headers:{Allow:'POST','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});
export async function POST(request:Request){return handle?handle(request):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});}
export const GET=methodNotAllowed;
export const HEAD=methodNotAllowed;
export const PUT=methodNotAllowed;
export const PATCH=methodNotAllowed;
export const DELETE=methodNotAllowed;
export const OPTIONS=methodNotAllowed;
