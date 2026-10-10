import {clientManagementRequest,clientManagementMethodNotAllowed} from '@/server/client-management-route';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>clientManagementRequest(request,'permissions');
export const POST=clientManagementMethodNotAllowed;
export const PUT=clientManagementMethodNotAllowed;
export const PATCH=clientManagementMethodNotAllowed;
export const DELETE=clientManagementMethodNotAllowed;
export const HEAD=clientManagementMethodNotAllowed;
export const OPTIONS=clientManagementMethodNotAllowed;
