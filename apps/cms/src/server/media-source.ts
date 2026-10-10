import 'server-only';
import { createHash } from 'node:crypto';
import type { CmsMediaIdentity } from '@/contracts/media';
import { loadConfig } from './config';
import { resourceId } from './source-contract';
import { selectSourceCookie } from './source-session';
import { CmsSourceError, type ValidatedSourceSession } from './wordpress-source';

const KEYS = ['resource','id','attachment','uuid','version','sha','variant'] as const;
const VARIANTS = ['card_320','card_640','detail_960','detail_1600'] as const;
const MAX_BYTES = 20 * 1024 * 1024;
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

function positiveInteger(value: string): number {
  if (!/^[1-9][0-9]*$/.test(value)) throw new Error();
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error();
  return number;
}

/** Browser input is an attachment identity, never a URL, storage key or credential. */
export function parseMediaQuery(query: URLSearchParams): CmsMediaIdentity {
  try {
    const seen = new Set<string>();
    for (const key of query.keys()) {
      if (!KEYS.includes(key as typeof KEYS[number]) || seen.has(key)) throw new Error();
      seen.add(key);
    }
    if (seen.size !== KEYS.length) throw new Error();
    const resource = resourceId(query.get('resource'));
    const id = query.get('id')!;
    if (!/^wp:[1-9][0-9]*$/.test(id)) throw new Error();
    positiveInteger(id.slice(3));
    const attachment = positiveInteger(query.get('attachment')!);
    const version = positiveInteger(query.get('version')!);
    const uuid = query.get('uuid')!;
    const sha = query.get('sha')!;
    const variant = query.get('variant')!;
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid)
      || !/^[0-9a-f]{64}$/.test(sha)
      || !VARIANTS.includes(variant as typeof VARIANTS[number])) throw new Error();
    return { resource, id, attachment, uuid, version, sha, variant:variant as CmsMediaIdentity['variant'] };
  } catch { throw new CmsSourceError('INVALID_REQUEST', 400); }
}

function validatedIdentity(value: CmsMediaIdentity): CmsMediaIdentity {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length !== KEYS.length || Object.keys(value).some(key => !KEYS.includes(key as typeof KEYS[number]))
      || typeof value.attachment !== 'number' || typeof value.version !== 'number'
      || KEYS.filter(key => key !== 'attachment' && key !== 'version').some(key => typeof value[key] !== 'string')) throw new Error();
    return parseMediaQuery(new URLSearchParams(Object.entries(value).map(([key, field]) => [key, String(field)])));
  } catch { throw new CmsSourceError('INVALID_REQUEST', 400); }
}

function validatedSession(value: ValidatedSourceSession): ValidatedSourceSession {
  try {
    if (!value || !Number.isSafeInteger(value.actorId) || value.actorId < 1
      || !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now() || value.expiresAt > Date.now() + 365 * 86400000
      || typeof value.cookie !== 'string' || selectSourceCookie(value.cookie) !== value.cookie
      || typeof value.restNonce !== 'string' || !/^[A-Za-z0-9]{10}$/.test(value.restNonce)) throw new Error();
    return { actorId:value.actorId, cookie:value.cookie, restNonce:value.restNonce, expiresAt:value.expiresAt };
  } catch { throw new CmsSourceError('AUTH_REQUIRED', 401); }
}

/** Also bounds mock/custom transports that do not themselves honor fetch's signal. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new Error('Transport timed out'));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once:true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Cleanup is best effort; producers may throw, reject or never settle. */
function cancelBody(target: {cancel():Promise<unknown>} | null | undefined): void {
  try { if (target) void target.cancel().catch(() => {}); } catch { /* Never replace the bounded result. */ }
}

export class WordPressMediaSource {
  private readonly origin: string;
  constructor(origin: string, private readonly fetcher: Fetcher = fetch) {
    this.origin = loadConfig({ ...process.env, WEACT_API_BASE_URL:origin }).sourceOrigin;
  }

  async read(input: CmsMediaIdentity, sourceSession: ValidatedSourceSession): Promise<Uint8Array> {
    const session = validatedSession(sourceSession);
    const identity = validatedIdentity(input);
    const query = new URLSearchParams({ resource:identity.resource, id:identity.id.slice(3),
      attachment:String(identity.attachment), uuid:identity.uuid, version:String(identity.version), sha:identity.sha, variant:identity.variant });
    let response: Response | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const signal = AbortSignal.timeout(5000);
      response = await abortable<Response>(this.fetcher(this.origin + '/wp-json/weact/v1/next-cms/media?' + query, {
        method:'GET', headers:{Accept:'image/webp',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},
        redirect:'error', cache:'no-store', signal,
      }).then(late => {
        // abortable may have already settled without assigning response. Dispose
        // that late body without acquiring a reader or reviving the request.
        if (signal.aborted) { cancelBody(late.body); throw new Error('Transport timed out'); }
        return late;
      }), signal);
      const errors: Record<number, ConstructorParameters<typeof CmsSourceError>[0]> = {
        400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',
      };
      if (errors[response.status]) throw new CmsSourceError(errors[response.status]!, response.status);
      if (response.status !== 200 || !/^image\/webp(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw new Error();
      const length = response.headers.get('Content-Length');
      let expected: number | null = null;
      if (length !== null) {
        expected = positiveInteger(length);
        if (expected < 12 || expected > MAX_BYTES) throw new Error();
      }
      reader = response.body?.getReader();
      if (!reader) throw new Error();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const result = await abortable(reader.read(), signal);
        if (result.done) break;
        if (!(result.value instanceof Uint8Array)) throw new Error();
        size += result.value.byteLength;
        if (size > MAX_BYTES || (expected !== null && size > expected)) throw new Error();
        chunks.push(result.value);
      }
      if (size < 12 || (expected !== null && size !== expected)) throw new Error();
      const body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
      if (body[0] !== 82 || body[1] !== 73 || body[2] !== 70 || body[3] !== 70
        || body[8] !== 87 || body[9] !== 69 || body[10] !== 66 || body[11] !== 80
        || createHash('sha256').update(body).digest('hex') !== identity.sha) throw new Error();
      signal.throwIfAborted();
      if (session.expiresAt <= Date.now()) throw new CmsSourceError('AUTH_REQUIRED',401);
      return body;
    } catch (error) {
      if (error instanceof CmsSourceError) throw error;
      throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    } finally {
      // Do not let a stalled cancellation extend the request deadline.
      if (reader) {
        cancelBody(reader);
        try { reader.releaseLock(); } catch { /* Pending reads/producer faults cannot replace the result. */ }
      } else cancelBody(response?.body);
    }
  }
}
