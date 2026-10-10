import {contentPreviewMediaRequest,contentPreviewMediaMethodNotAllowed} from '@/server/content-preview-media-http';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return contentPreviewMediaRequest(request,(await params).id);}
export const HEAD=()=>contentPreviewMediaMethodNotAllowed(true);
export const POST=()=>contentPreviewMediaMethodNotAllowed();
export const PUT=POST;
export const PATCH=POST;
export const DELETE=POST;
export const OPTIONS=POST;
