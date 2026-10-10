import {publicContentPhotoRequest,publicContentPhotoMethodNotAllowed} from '@/server/public-content-photo-http';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return publicContentPhotoRequest(request,params);}
export const HEAD=()=>publicContentPhotoMethodNotAllowed(true);
export const POST=()=>publicContentPhotoMethodNotAllowed();
export const PUT=POST;
export const PATCH=POST;
export const DELETE=POST;
export const OPTIONS=POST;
