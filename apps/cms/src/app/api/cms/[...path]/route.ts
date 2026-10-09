import { cmsRequest } from '@/server/cms-http';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return cmsRequest(request); }
export async function POST(request: Request) { return cmsRequest(request, true); }
export const PUT = POST;
export const PATCH = POST;
export const DELETE = POST;
