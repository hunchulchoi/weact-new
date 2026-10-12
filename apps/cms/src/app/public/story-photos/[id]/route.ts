import {publicStoryPhotoRequest} from '@/server/public-story-photo-http';
export const dynamic='force-dynamic';
export function GET(request:Request,{params}:{params:Promise<{id:string}>}){return publicStoryPhotoRequest(request,params);}
export function HEAD(){return new Response(null,{status:405,headers:{Allow:'GET','Cache-Control':'private, no-store'}});}
export const POST=HEAD;
export const PUT=HEAD;
export const PATCH=HEAD;
export const DELETE=HEAD;
export const OPTIONS=HEAD;
