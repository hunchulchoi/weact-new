export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ status: 'ok', application: 'weact-cms' }, { headers: { 'Cache-Control': 'no-store' } });
}
