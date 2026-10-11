import { cmsRequest } from '@/server/cms-http';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return cmsRequest(request); }
export async function POST(request: Request) { return cmsRequest(request, true); }
export async function PUT(request: Request) { return cmsRequest(request, true); }
export async function PATCH(request: Request) { return cmsRequest(request, true); }
export async function DELETE(request: Request) { return cmsRequest(request, true); }
