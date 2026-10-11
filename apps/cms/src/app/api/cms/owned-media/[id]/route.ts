import {createOwnedCmsMediaReadHandler} from '@/server/owned-cms-media-http';
import {ownedCmsMediaRuntime} from '@/server/owned-cms-media-runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createOwnedCmsMediaReadHandler({publicOrigin:origin,read:input=>ownedCmsMediaRuntime.read(input)}):null;
const unavailable=()=>Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
const methodNotAllowed=()=>Response.json({error:{code:'METHOD_NOT_ALLOWED'}},{status:405,headers:{Allow:'GET','Cache-Control':'private, no-store',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return handle?handle(request,(await params).id):unavailable();}
export function HEAD(){return methodNotAllowed();}
export function POST(){return methodNotAllowed();}
export function PUT(){return methodNotAllowed();}
export function PATCH(){return methodNotAllowed();}
export function DELETE(){return methodNotAllowed();}
export function OPTIONS(){return methodNotAllowed();}
