import { animalManagementPhotosRequest } from '@/server/animal-management-photos-http';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(request:Request,{params}:Context){return animalManagementPhotosRequest(request,params);}
const methodNotAllowed = (request:Request,_context:Context)=>animalManagementPhotosRequest(request,'');
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
export const HEAD = methodNotAllowed;
export const OPTIONS = methodNotAllowed;
