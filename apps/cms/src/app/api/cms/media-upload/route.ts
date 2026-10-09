import { loadConfig } from '@/server/config';
import { parseMediaUploadQuery, readUploadBody, uploadMime, WordPressMediaUploadSource } from '@/server/media-upload-source';
import { selectSourceCookie } from '@/server/source-session';
import { CmsSourceError, WordPressSource } from '@/server/wordpress-source';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const PRIVATE_HEADERS = {'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
export async function POST(request: Request): Promise<Response> {
  try {
    const signal = AbortSignal.any([request.signal,AbortSignal.timeout(60000)]);
    const cookie = selectSourceCookie(request.headers.get('Cookie'));
    if (!cookie) throw new CmsSourceError('AUTH_REQUIRED',401);
    const query = parseMediaUploadQuery(new URL(request.url).searchParams);
    const mime = uploadMime(request.headers.get('Content-Type'));
    const config = loadConfig();
    if (request.headers.get('Origin') !== config.publicOrigin) throw new CmsSourceError('FORBIDDEN',403);
    if (!config.writesEnabled) throw new CmsSourceError('WRITE_DISABLED',503);
    signal.throwIfAborted();
    const session = await new WordPressSource(config.sourceOrigin).authenticate(cookie);
    const bytes = await readUploadBody(request,signal);
    const result = await new WordPressMediaUploadSource(config.sourceOrigin).upload(query,session,bytes,mime,signal);
    return Response.json(result,{status:200,headers:PRIVATE_HEADERS});
  } catch (error) {
    const safe = error instanceof CmsSourceError ? error : new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:PRIVATE_HEADERS});
  }
}
function methodNotAllowed(head: boolean): Response {
  const response = Response.json({error:{code:'INVALID_REQUEST',message:'POST 요청이 필요합니다.'}},
    {status:405,headers:{...PRIVATE_HEADERS,Allow:'POST'}});
  return head ? new Response(null,{status:response.status,headers:response.headers}) : response;
}
export function GET(): Response { return methodNotAllowed(false); }
export function HEAD(): Response { return methodNotAllowed(true); }
