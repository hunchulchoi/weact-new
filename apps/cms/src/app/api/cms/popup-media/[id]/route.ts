import {createOwnedCmsMediaReadHandler} from '@/server/owned-cms-media-http';
import {readPopupMedia} from '@/server/popup-media';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!origin)return Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503});return createOwnedCmsMediaReadHandler({publicOrigin:origin,path:id=>`/api/cms/popup-media/${id}`,read:readPopupMedia})(request,(await params).id);}
