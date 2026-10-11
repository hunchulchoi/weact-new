import { CmsSessionError } from '../application/cms-session-resolver';
import { readOwnedCmsSessionToken } from './owned-cms-session-http';
import { ownedCmsSessionRuntime } from './owned-cms-session-runtime';

const HEADERS = {
  'Cache-Control': 'private, no-store',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
};

function error(status: number, code: string): Response {
  return Response.json({ error: { code } }, { status, headers: HEADERS });
}

/** Retires the old generic editor write endpoint without forwarding requests to WordPress. */
export async function retiredLegacyCmsMutation(request: Request): Promise<Response> {
  if (!request.headers.get('Cookie')) return error(401, 'AUTH_REQUIRED');
  if (request.method !== 'POST') return error(405, 'METHOD_NOT_ALLOWED');

  const token = readOwnedCmsSessionToken(request);
  if (!token) return error(401, 'AUTH_REQUIRED');

  try {
    await ownedCmsSessionRuntime.resolve(token);
  } catch (cause) {
    if (cause instanceof CmsSessionError && cause.code === 'AUTH_REQUIRED') return error(401, 'AUTH_REQUIRED');
    return error(503, 'SOURCE_UNAVAILABLE');
  }

  return error(410, 'LEGACY_EDITOR_RETIRED');
}
