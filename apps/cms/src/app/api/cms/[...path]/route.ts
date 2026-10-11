import { cmsRequest } from '@/server/cms-http';
import { retiredLegacyCmsMutation } from '@/server/legacy-cms-retirement-http';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return cmsRequest(request); }
export async function POST(request: Request) { return retiredLegacyCmsMutation(request); }
export async function PUT(request: Request) { return retiredLegacyCmsMutation(request); }
export async function PATCH(request: Request) { return retiredLegacyCmsMutation(request); }
export async function DELETE(request: Request) { return retiredLegacyCmsMutation(request); }
