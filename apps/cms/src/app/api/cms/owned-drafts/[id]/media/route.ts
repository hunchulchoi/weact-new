import { createOwnedCmsMediaLibraryHandler, createOwnedCmsMediaUploadHandler } from '@/server/owned-cms-media-http';
import { ownedCmsMediaRuntime } from '@/server/owned-cms-media-runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const origin = process.env.WEACT_CMS_PUBLIC_ORIGIN;
const handle = origin ? createOwnedCmsMediaUploadHandler({ publicOrigin: origin, upload: (input) => ownedCmsMediaRuntime.upload(input) }) : null;
const library = origin ? createOwnedCmsMediaLibraryHandler({ publicOrigin: origin, list: (input) => ownedCmsMediaRuntime.list(input) }) : null;
const methodNotAllowed = () => Response.json({ error: { code: 'METHOD_NOT_ALLOWED' } }, { status: 405, headers: { Allow: 'GET, POST', 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'X-Content-Type-Options': 'nosniff' } });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return library ? library(request, (await params).id) : Response.json({ error: { code: 'SOURCE_UNAVAILABLE' } }, { status: 503, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle ? handle(request, (await params).id) : Response.json({ error: { code: 'SOURCE_UNAVAILABLE' } }, { status: 503, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
}
export const HEAD = GET;
export const PUT = GET;
export const PATCH = GET;
export const DELETE = GET;
export const OPTIONS = GET;
