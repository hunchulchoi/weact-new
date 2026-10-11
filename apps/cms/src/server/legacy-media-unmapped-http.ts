/** Legacy attachment/object manifests have not been verified for Next delivery. */
const HEADERS = {
  'Cache-Control': 'private, no-store',
  'Vary': 'Cookie',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

export function legacyMediaUnmappedResponse(head = false): Response {
  const response = Response.json({ error: { code: 'SOURCE_UNAVAILABLE' } }, { status: 503, headers: HEADERS });
  return head ? new Response(null, { status: response.status, headers: response.headers }) : response;
}

export function legacyMediaMethodNotAllowed(head = false, allow = 'GET'): Response {
  const response = Response.json({ error: { code: 'METHOD_NOT_ALLOWED' } }, { status: 405, headers: { ...HEADERS, Allow: allow } });
  return head ? new Response(null, { status: response.status, headers: response.headers }) : response;
}
