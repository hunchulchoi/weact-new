import { loadConfig } from '@/server/config';
import { parseMediaLibraryQuery, WordPressMediaLibrarySource } from '@/server/media-library-source';
import { selectSourceCookie } from '@/server/source-session';
import { CmsSourceError, WordPressSource } from '@/server/wordpress-source';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const PRIVATE_HEADERS = {'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
async function serve(request: Request, head: boolean): Promise<Response> {
  let response: Response;
  try {
    const cookie = selectSourceCookie(request.headers.get('Cookie'));
    if (!cookie) throw new CmsSourceError('AUTH_REQUIRED',401);
    const query = parseMediaLibraryQuery(new URL(request.url).searchParams);
    const config = loadConfig();
    const session = await new WordPressSource(config.sourceOrigin).authenticate(cookie);
    const page = await new WordPressMediaLibrarySource(config.sourceOrigin).read(query,session);
    response = Response.json(page,{status:200,headers:PRIVATE_HEADERS});
  } catch (error) {
    const safe = error instanceof CmsSourceError ? error : new CmsSourceError('SOURCE_UNAVAILABLE',503);
    response = Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:PRIVATE_HEADERS});
  }
  return head ? new Response(null,{status:response.status,headers:response.headers}) : response;
}
export function GET(request: Request): Promise<Response> { return serve(request,false); }
export function HEAD(request: Request): Promise<Response> { return serve(request,true); }
