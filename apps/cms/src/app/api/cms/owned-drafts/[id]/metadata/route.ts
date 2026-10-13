import {ownedDraftManagementRequest} from '@/server/owned-draft-management-http';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return ownedDraftManagementRequest(request,(await params).id,'metadata');}
export const POST=GET;
