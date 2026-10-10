import {publicAnimalPhotoRequest,publicAnimalPhotoMethodNotAllowed} from '@/server/public-animal-photo-http';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return publicAnimalPhotoRequest(request,params);}
export const HEAD=()=>publicAnimalPhotoMethodNotAllowed(true);
export const POST=()=>publicAnimalPhotoMethodNotAllowed();
export const PUT=POST;
export const PATCH=POST;
export const DELETE=POST;
export const OPTIONS=POST;
