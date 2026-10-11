import {createOwnedCmsPublicationHandler} from '@/server/owned-cms-publication-http';
import {ownedCmsPublicationRuntime} from '@/server/owned-cms-publication-runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createOwnedCmsPublicationHandler({publicOrigin:origin,publish:(token,input)=>ownedCmsPublicationRuntime.publish(token,input),revoke:(token,input)=>ownedCmsPublicationRuntime.revoke(token,input)}):null;
const unavailable=()=>Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'}});
const methodNotAllowed=()=>Response.json({error:{code:'METHOD_NOT_ALLOWED'}},{status:405,headers:{Allow:'POST, DELETE','Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'}});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){return handle?handle(request,(await params).id,'publish'):unavailable();}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){return handle?handle(request,(await params).id,'revoke'):unavailable();}
export const GET=methodNotAllowed;
export const HEAD=methodNotAllowed;
export const PUT=methodNotAllowed;
export const PATCH=methodNotAllowed;
export const OPTIONS=methodNotAllowed;
