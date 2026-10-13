import {createOwnedCmsMediaUploadHandler} from '@/server/owned-cms-media-http';
import {uploadPopupMedia} from '@/server/popup-media';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!origin)return Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503});return createOwnedCmsMediaUploadHandler({publicOrigin:origin,path:id=>`/api/cms/popups/${id}/media`,upload:uploadPopupMedia})(request,(await params).id);}
