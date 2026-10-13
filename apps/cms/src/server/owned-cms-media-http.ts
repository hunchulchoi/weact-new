import { CmsSessionError } from '../application/cms-session-resolver';
import { OwnedCmsMediaError, type OwnedCmsMediaReadResult } from '../application/owned-cms-media-service';
import type { OwnedCmsMediaLibrary } from '../contracts/owned-cms-media';
import type { OwnedCmsMediaMime } from '../contracts/owned-cms-media';
import type { OwnedCmsMediaVariant } from '../contracts/owned-cms-media';
import { OWNED_CMS_SESSION_COOKIE } from './owned-draft-preview-http';
import { ownedCmsPublicOrigin, ownedCmsRequestUrl } from './owned-cms-origin';

const MAX_BODY_BYTES = 20 * 1024 * 1024;
const BODY_TIMEOUT_MS = 30_000;
const HEADERS = {
  'Cache-Control': 'private, no-store',
  Vary: 'Cookie',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
};
type Upload = (input: { token: string; draftId: string; mutationId: string; mimeType: OwnedCmsMediaMime; bytes: Uint8Array }) => Promise<unknown>;

function response(status: number, code: string, extra: HeadersInit = {}): Response {
  return Response.json({ error: { code } }, { status, headers: { ...HEADERS, ...extra } });
}
function cookie(request: Request): string | null {
  const raw = request.headers.get('cookie');
  if (!raw) return null;
  const values: string[] = [];
  for (const part of raw.split(';')) {
    const at = part.indexOf('=');
    if (at >= 0 && part.slice(0, at).trim() === OWNED_CMS_SESSION_COOKIE) values.push(part.slice(at + 1).trim());
  }
  return values.length === 1 && /^[a-f0-9]{64}$/.test(values[0]!) ? values[0]! : null;
}
function uuid(value: string): boolean { return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value); }
async function readBody(request: Request, declared: string | null): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('missing body');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectDeadline: ((reason: unknown) => void) | undefined;
  const abort = () => rejectDeadline?.(new Error('aborted'));
  try {
    const deadline = new Promise<never>((_, reject) => { rejectDeadline = reject; timer = setTimeout(() => reject(new Error('timeout')), BODY_TIMEOUT_MS); });
    request.signal.addEventListener('abort', abort, { once: true });
    if (request.signal.aborted) throw new Error('aborted');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const part = await Promise.race([reader.read(), deadline]);
      if (request.signal.aborted) throw new Error('aborted');
      if (part.done) break;
      if (!ArrayBuffer.isView(part.value) || Object.prototype.toString.call(part.value) !== '[object Uint8Array]') throw new Error('invalid chunk');
      const chunk = part.value as Uint8Array;
      size += chunk.byteLength;
      if (size > MAX_BODY_BYTES) throw new Error('too large');
      chunks.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
    }
    if (size < 12 || (declared !== null && Number(declared) !== size)) throw new Error('invalid length');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', abort);
    try { void reader.cancel().catch(() => {}); } catch { /* cleanup only */ }
    try { reader.releaseLock(); } catch { /* cleanup only */ }
  }
}
function mime(value: string | null): OwnedCmsMediaMime | null {
  const type = value?.split(';', 1)[0]?.trim().toLowerCase();
  return type === 'image/jpeg' || type === 'image/png' || type === 'image/webp' ? type : null;
}
function matches(bytes: Uint8Array, type: OwnedCmsMediaMime): boolean {
  if (type === 'image/webp') return bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80;
  if (type === 'image/png') return bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
  return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
}

export function createOwnedCmsMediaUploadHandler(options: { publicOrigin: string; upload: Upload;validId?:(id:string)=>boolean;path?:(id:string)=>string }) {
  const expectedOrigin = ownedCmsPublicOrigin(options.publicOrigin);
  return async function handle(request: Request, id: string): Promise<Response> {
    if (request.method !== 'POST') return response(405, 'METHOD_NOT_ALLOWED', { Allow: 'POST' });
    const url = ownedCmsRequestUrl(request, expectedOrigin);
    if (!url || url.pathname !== (options.path?.(id)??`/api/cms/owned-drafts/${id}/media`) || url.search || url.hash || !(options.validId??uuid)(id)) return response(400, 'INVALID_REQUEST');
    const origin = request.headers.get('origin');
    if (origin !== expectedOrigin || request.headers.get('sec-fetch-site') === 'cross-site') return response(403, 'ORIGIN_FORBIDDEN');
    const token = cookie(request);
    if (!token) return response(401, 'AUTH_REQUIRED');
    const contentType = mime(request.headers.get('content-type'));
    const mutationId = request.headers.get('x-cms-mutation-id');
    if (!contentType || !mutationId || !uuid(mutationId)) return response(400, 'INVALID_REQUEST');
    const length = request.headers.get('content-length');
    if (length !== null && (!/^(?:0|[1-9][0-9]*)$/.test(length) || Number(length) > MAX_BODY_BYTES)) return response(400, 'INVALID_REQUEST');
    let bytes: Uint8Array;
    try { bytes = await readBody(request, length); } catch { return response(400, 'INVALID_REQUEST'); }
    if (!matches(bytes, contentType)) return response(400, 'INVALID_REQUEST');
    try {
      const result = await options.upload({ token, draftId: id, mutationId, mimeType: contentType, bytes });
      return Response.json(result, { status: 201, headers: HEADERS });
    } catch (error) {
      if (error instanceof CmsSessionError) return response(error.status, error.code);
      if (error instanceof OwnedCmsMediaError) return response(error.status, error.code);
      return response(503, 'SOURCE_UNAVAILABLE');
    }
  };
}

type List=(input:{token:string;draftId:string})=>Promise<OwnedCmsMediaLibrary>;
export function createOwnedCmsMediaLibraryHandler(options:{publicOrigin:string;list:List}){
 const expectedOrigin=ownedCmsPublicOrigin(options.publicOrigin);
 return async function handle(request:Request,id:string):Promise<Response>{
  if(request.method!=='GET')return response(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  const url=ownedCmsRequestUrl(request,expectedOrigin),origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if(!url||url.pathname!==`/api/cms/owned-drafts/${id}/media`||url.search||url.hash||!uuid(id))return response(400,'INVALID_REQUEST');
  if(origin!==null&&origin!==expectedOrigin||site!==null&&site!=='same-origin')return response(403,'ORIGIN_FORBIDDEN');
  const token=cookie(request);if(!token)return response(401,'AUTH_REQUIRED');
  try{const result=await options.list({token,draftId:id});if(!result||result.draftId!==id||!Array.isArray(result.items)||typeof result.hasMore!=='boolean')return response(503,'SOURCE_UNAVAILABLE');return Response.json(result,{status:200,headers:HEADERS});}
  catch(error){if(error instanceof CmsSessionError)return response(error.status,error.code);if(error instanceof OwnedCmsMediaError)return response(error.status,error.code);return response(503,'SOURCE_UNAVAILABLE');}
 };
}

type Read=(input:{token:string;assetId:string;variant:OwnedCmsMediaVariant;sha256:string})=>Promise<OwnedCmsMediaReadResult>;
const READ_HEAD={...HEADERS,'Cross-Origin-Resource-Policy':'same-origin'};
function readResponse(status:number,code:string){return Response.json({error:{code}},{status,headers:READ_HEAD});}
export function createOwnedCmsMediaReadHandler(options:{publicOrigin:string;read:Read;path?:(id:string)=>string}){
  const expectedOrigin=ownedCmsPublicOrigin(options.publicOrigin);
  return async function handle(request:Request,id:string):Promise<Response>{
    if(request.method!=='GET')return readResponse(405,'METHOD_NOT_ALLOWED');
    const url=ownedCmsRequestUrl(request,expectedOrigin);
    if(!url||url.pathname!==(options.path?.(id)??`/api/cms/owned-media/${id}`)||url.hash||!uuid(id))return readResponse(400,'INVALID_REQUEST');
    const keys=[...url.searchParams.keys()],variant=url.searchParams.getAll('variant'),sha256=url.searchParams.getAll('sha');
    if(keys.length!==2||variant.length!==1||sha256.length!==1||keys.some(key=>key!=='variant'&&key!=='sha')||!['card_320','card_640','detail_960','detail_1600'].includes(variant[0]!)||!/^[a-f0-9]{64}$/.test(sha256[0]!))return readResponse(400,'INVALID_REQUEST');
    const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
    if(origin!==null&&origin!==expectedOrigin||site!==null&&site!=='same-origin')return readResponse(403,'ORIGIN_FORBIDDEN');
    const token=cookie(request);if(!token)return readResponse(401,'AUTH_REQUIRED');
    try{
      const result=await options.read({token,assetId:id,variant:variant[0] as OwnedCmsMediaVariant,sha256:sha256[0]!});
      if(!result||result.mimeType!=='image/webp'||result.sha256!==sha256[0]||!(result.bytes instanceof Uint8Array)||!Number.isSafeInteger(result.width)||!Number.isSafeInteger(result.height))return readResponse(503,'SOURCE_UNAVAILABLE');
      return new Response(Uint8Array.from(result.bytes),{status:200,headers:{...READ_HEAD,'Content-Type':'image/webp','Content-Length':String(result.bytes.byteLength),'Content-Disposition':`inline; filename="${id}-${variant[0]}.webp"`,'ETag':`"${result.sha256}"`}});
    }catch(error){
      if(error instanceof CmsSessionError)return readResponse(error.status,error.code);
      if(error instanceof OwnedCmsMediaError)return error.code==='FORBIDDEN'||error.code==='CONFLICT'?readResponse(404,'NOT_FOUND'):readResponse(error.status,error.code);
      return readResponse(503,'SOURCE_UNAVAILABLE');
    }
  };
}
