import { loadConfig } from '@/server/config';
import { WordPressSource } from '@/server/wordpress-source';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const config = loadConfig();
    const source = await new WordPressSource(config.sourceOrigin).probe();
    return Response.json({ status: 'ready', source: source.source, writesEnabled: source.writesEnabled }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ status: 'unavailable', message: '기존 자료 연결을 확인해 주세요.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
