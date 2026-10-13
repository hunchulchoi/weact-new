import {publicPopupPhoto} from '@/server/popup-media';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return publicPopupPhoto(request,(await params).id);}
