export const dynamic = 'force-dynamic';
function unavailable() {
  return Response.json({ error: { code: 'AUTH_REQUIRED', message: '로그인이 필요합니다.' } }, {
    status: 401, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });
}
// Private content stays closed until the existing-account auth adapter is verified.
export const GET = unavailable;
export const POST = unavailable;
export const PUT = unavailable;
export const PATCH = unavailable;
export const DELETE = unavailable;
