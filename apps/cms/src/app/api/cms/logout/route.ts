import {logoutRequest,logoutMethodNotAllowed} from '@/server/logout-http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function POST(request:Request){return logoutRequest(request);}
export function GET(){return logoutMethodNotAllowed();}
export function HEAD(){return logoutMethodNotAllowed(true);}
export const PUT=GET;
export const PATCH=GET;
export const DELETE=GET;
export const OPTIONS=GET;
