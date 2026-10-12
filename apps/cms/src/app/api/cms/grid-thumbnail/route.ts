import {gridThumbnailRequest} from '@/server/grid-thumbnail-http';
export const dynamic='force-dynamic';
export const GET=gridThumbnailRequest;
export const HEAD=()=>new Response(null,{status:405,headers:{Allow:'GET','Cache-Control':'private, no-store'}});
