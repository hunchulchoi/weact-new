import {createClientManagementNativeHandler} from '@/server/client-management-native-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';
import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
export const dynamic = 'force-dynamic';
export const runtime='nodejs';
const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle=origin?createClientManagementNativeHandler({publicOrigin:origin,resolve:token=>ownedCmsSessionRuntime.resolve(token),read:(mode,actorId)=>cmsPostgresRuntime().clientManagement.read(mode,actorId)}):null;
async function dispatch(request:Request){return handle?handle(request,'permissions'):Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});}
export const GET=dispatch;
export const HEAD=dispatch;
export const POST=dispatch;
export const PUT=dispatch;
export const PATCH=dispatch;
export const DELETE=dispatch;
export const OPTIONS=dispatch;
