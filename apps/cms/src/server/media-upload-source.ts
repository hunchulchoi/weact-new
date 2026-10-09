import 'server-only';
import type { CmsMediaIdentity } from '@/contracts/media';
import type { CmsMediaLibraryItem } from '@/contracts/media-library';
import type { CmsMediaUploadMime, CmsMediaUploadQuery, CmsMediaUploadResult } from '@/contracts/media-upload';
import { loadConfig } from './config';
import { parseMediaQuery } from './media-source';
import { record, resourceId, textValue } from './source-contract';
import { selectSourceCookie } from './source-session';
import { CmsSourceError, type ValidatedSourceSession } from './wordpress-source';

const KEYS = ['resource','id','version','mutationId'] as const;
const MAX_UPLOAD = 20 * 1024 * 1024;
const MAX_RESPONSE = 64 * 1024;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MIMES: readonly string[] = ['image/jpeg','image/png','image/webp'];
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
function positive(value: string, maximum = Number.MAX_SAFE_INTEGER): number {
  if (!/^[1-9][0-9]*$/.test(value)) throw new Error();
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) throw new Error();
  return number;
}
export function parseMediaUploadQuery(params: URLSearchParams): CmsMediaUploadQuery {
  try {
    const keys = [...params.keys()];
    if (keys.length !== KEYS.length || KEYS.some(key => params.getAll(key).length !== 1)) throw new Error();
    const resource = resourceId(params.get('resource'));
    const id = params.get('id')!;
    const version = params.get('version')!;
    const mutationId = params.get('mutationId')!;
    if (!/^wp:[1-9][0-9]*$/.test(id)) throw new Error();
    positive(id.slice(3));
    if (!/^sha256:[0-9a-f]{64}$/.test(version) || !UUID.test(mutationId)) throw new Error();
    return {resource,id,version,mutationId};
  } catch { throw new CmsSourceError('INVALID_REQUEST',400); }
}
function queryValue(value: CmsMediaUploadQuery): CmsMediaUploadQuery {
  try {
    const row = record(value);
    if (Object.keys(row).length !== KEYS.length || Object.keys(row).some(key => !KEYS.includes(key as typeof KEYS[number]))
      || KEYS.some(key => typeof row[key] !== 'string')) throw new Error();
    return parseMediaUploadQuery(new URLSearchParams(Object.entries(row) as [string,string][]));
  } catch { throw new CmsSourceError('INVALID_REQUEST',400); }
}
function sessionValue(value: ValidatedSourceSession): ValidatedSourceSession {
  try {
    if (!value || !Number.isSafeInteger(value.actorId) || value.actorId < 1
      || !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now() || value.expiresAt > Date.now() + 365 * 86400000
      || typeof value.cookie !== 'string' || selectSourceCookie(value.cookie) !== value.cookie
      || typeof value.restNonce !== 'string' || !/^[A-Za-z0-9]{10}$/.test(value.restNonce)) throw new Error();
    return {actorId:value.actorId,cookie:value.cookie,restNonce:value.restNonce,expiresAt:value.expiresAt};
  } catch { throw new CmsSourceError('AUTH_REQUIRED',401); }
}
export function uploadMime(value: string | null): CmsMediaUploadMime {
  if (!value || !MIMES.includes(value)) throw new CmsSourceError('INVALID_REQUEST',400);
  return value as CmsMediaUploadMime;
}
function mediaValue(value: unknown, query: CmsMediaUploadQuery, attachment: number, variant: 'card_320' | 'detail_960'): CmsMediaIdentity {
  const row = record(value);
  if (row.resource !== query.resource || row.id !== query.id || row.attachment !== attachment || row.variant !== variant
    || !Number.isSafeInteger(row.version) || (row.version as number) < 1 || typeof row.uuid !== 'string' || typeof row.sha !== 'string') throw new Error();
  return parseMediaQuery(new URLSearchParams({resource:query.resource,id:query.id,attachment:String(attachment),
    uuid:row.uuid,version:String(row.version),sha:row.sha,variant}));
}
function assetValue(value: unknown, query: CmsMediaUploadQuery): CmsMediaLibraryItem {
  const row = record(value);
  if (!Number.isSafeInteger(row.id) || (row.id as number) < 1
    || !Number.isSafeInteger(row.width) || (row.width as number) < 1 || (row.width as number) > 960
    || !Number.isSafeInteger(row.height) || (row.height as number) < 1 || (row.height as number) > 16384) throw new Error();
  const id = row.id as number;
  const thumbnail = mediaValue(row.thumbnail,query,id,'card_320');
  const image = mediaValue(row.image,query,id,'detail_960');
  if (thumbnail.uuid !== image.uuid || thumbnail.version !== image.version) throw new Error();
  return {id,alt:textValue(row.alt,2000),caption:textValue(row.caption,4000),width:row.width as number,height:row.height as number,thumbnail,image};
}
function resultValue(value: unknown, query: CmsMediaUploadQuery): CmsMediaUploadResult {
  const row = record(value);
  if (row.resource !== query.resource || row.id !== query.id || row.mutationId !== query.mutationId || row.pending !== true
    || !Number.isSafeInteger(row.expiresAt) || (row.expiresAt as number) <= Date.now() || (row.expiresAt as number) > Date.now() + 30 * 60000) throw new Error();
  return {resource:query.resource,id:query.id,mutationId:query.mutationId,expiresAt:row.expiresAt as number,pending:true,asset:assetValue(row.asset,query)};
}
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve,reject) => {
    const abort = () => reject(new Error('Transport aborted'));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort',abort,{once:true});
    promise.then(resolve,reject).finally(() => signal.removeEventListener('abort',abort));
  });
}
async function boundedBody(stream: ReadableStream<Uint8Array> | null, signal: AbortSignal, maximum: number,
  expected: number | null, incoming = false): Promise<Uint8Array<ArrayBuffer>> {
  const fail = () => { throw incoming ? new CmsSourceError('INVALID_REQUEST',400) : new Error(); };
  const reader = stream?.getReader();
  if (!reader) return fail();
  try {
    const chunks: Uint8Array[] = [];let size = 0;
    while (true) {
      const result = await abortable(reader.read(),signal);
      if (result.done) break;
      if (!(result.value instanceof Uint8Array)) return fail();
      size += result.value.byteLength;
      if (size > maximum || (expected !== null && size > expected)) return fail();
      chunks.push(result.value);
    }
    if ((expected !== null && size !== expected) || (incoming && size < 12)) return fail();
    const bytes = new Uint8Array(size);let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk,offset);offset += chunk.byteLength; }
    signal.throwIfAborted();
    return bytes;
  } finally { void reader.cancel().catch(() => {});reader.releaseLock(); }
}
/** Reads the raw browser stream under its original abort/deadline; never parses multipart. */
export async function readUploadBody(request: Request, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  let expected: number | null = null;
  try {
    const length = request.headers.get('Content-Length');
    if (length !== null) { expected = positive(length,MAX_UPLOAD);if (expected < 12) throw new Error(); }
  } catch { throw new CmsSourceError('INVALID_REQUEST',400); }
  try { return await boundedBody(request.body,signal,MAX_UPLOAD,expected,true); }
  catch (error) { if (error instanceof CmsSourceError) throw error;throw new CmsSourceError('SOURCE_UNAVAILABLE',503); }
}

export class WordPressMediaUploadSource {
  private readonly origin: string;
  private readonly writesEnabled: boolean;
  constructor(origin: string, private readonly fetcher: Fetcher = fetch) {
    const config = loadConfig({...process.env,WEACT_API_BASE_URL:origin});
    this.origin = config.sourceOrigin;this.writesEnabled = config.writesEnabled;
  }
  async upload(input: CmsMediaUploadQuery, sourceSession: ValidatedSourceSession, bytes: Uint8Array,
    declaredMime: CmsMediaUploadMime, incomingSignal?: AbortSignal): Promise<CmsMediaUploadResult> {
    if (!this.writesEnabled) throw new CmsSourceError('WRITE_DISABLED',503);
    const session = sessionValue(sourceSession);
    const query = queryValue(input);
    const mime = uploadMime(declaredMime);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12 || bytes.byteLength > MAX_UPLOAD) throw new CmsSourceError('INVALID_REQUEST',400);
    const snapshot = Uint8Array.from(bytes);
    const params = new URLSearchParams({...query,id:query.id.slice(3)});
    let response: Response | undefined;
    try {
      const timeout = AbortSignal.timeout(60000);
      const signal = incomingSignal ? AbortSignal.any([timeout,incomingSignal]) : timeout;
      signal.throwIfAborted();
      response = await abortable(this.fetcher(this.origin + '/wp-json/weact/v1/next-cms/media-upload?' + params, {
        method:'POST',redirect:'error',cache:'no-store',signal,body:snapshot,
        headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce,'Content-Type':mime},
      }),signal);
      const errors: Record<number,ConstructorParameters<typeof CmsSourceError>[0]> = {
        400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',413:'INVALID_REQUEST',422:'UNSUPPORTED_CONTENT',
      };
      if (errors[response.status]) throw new CmsSourceError(errors[response.status]!,response.status === 413 ? 400 : response.status);
      if (response.status !== 200 || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw new Error();
      const length = response.headers.get('Content-Length');
      const expected = length === null ? null : positive(length,MAX_RESPONSE);
      const body = await boundedBody(response.body,signal,MAX_RESPONSE,expected);
      const result = resultValue(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body)),query);
      signal.throwIfAborted();
      if (session.expiresAt <= Date.now()) throw new CmsSourceError('AUTH_REQUIRED',401);
      return result;
    } catch (error) {
      if (error instanceof CmsSourceError && response?.status !== 200) throw error;
      if (error instanceof CmsSourceError && error.code === 'AUTH_REQUIRED') throw error;
      throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    } finally {
      if (response?.body && !response.body.locked) void response.body.cancel().catch(() => {});
    }
  }
}
