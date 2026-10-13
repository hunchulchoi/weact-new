import {ownedPublicPhotoRequest} from '@/server/owned-public-photo';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return ownedPublicPhotoRequest(request,(await params).id);}
