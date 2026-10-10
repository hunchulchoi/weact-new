import {contentPreviewRequest,contentPreviewMethodNotAllowed} from '@/server/content-preview-http';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){return contentPreviewRequest(request,(await params).id);}
export const GET=()=>contentPreviewMethodNotAllowed();
export const HEAD=()=>contentPreviewMethodNotAllowed(true);
export const PUT=GET;
export const PATCH=GET;
export const DELETE=GET;
export const OPTIONS=GET;
