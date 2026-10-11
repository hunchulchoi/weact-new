const HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' };

/** Old editor APIs are retired; the Next-owned draft routes provide the supported CMS path. */
export async function retiredLegacyEditorEndpoint(request?: Request, _context?: unknown): Promise<Response> {
  if (request?.method === 'HEAD') return new Response(null, { status: 410, headers: HEADERS });
  return Response.json({ error: { code: 'LEGACY_ENDPOINT_RETIRED' } }, { status: 410, headers: HEADERS });
}
