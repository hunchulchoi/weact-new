import "server-only";
import { createHash } from "node:crypto";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { CmsMediaIdentity } from "@/contracts/media";
const MAX_BYTES = 20 * 1024 * 1024,
  UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,
  SHA = /^[a-f0-9]{64}$/;
const VARIANTS = ["card_320", "card_640", "detail_960", "detail_1600"] as const,
  MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
type Variant = (typeof VARIANTS)[number];
type Mime = (typeof MIMES)[number];
type Env = Record<string, string | undefined>;
export type S3ObjectStoreConfig = Readonly<{
  endpoint: string;
  region: string;
  forcePathStyle: true;
  accessKeyId: string;
  secretAccessKey: string;
  keyPrefix: string;
  buckets: Readonly<Record<"staging" | "originals" | "derivatives", string>>;
}>;
/** Internal, DB-backed immutable manifest. objectKey is preserved verbatim. */
export type CmsStoredObjectReference = Readonly<{
  kind: "originals" | "derivatives";
  objectKey: string;
  assetUuid: string;
  assetVersion: number;
  variant?: Variant;
  sha256: string;
  mimeType: Mime;
  byteSize: number;
}>;
export type S3ObjectResponse = Readonly<{
  body: AsyncIterable<Uint8Array> | Uint8Array;
  contentType?: string;
  contentLength?: number | string;
}>;
export type S3ObjectTransport = Readonly<{
  get(input: {
    bucket: string;
    key: string;
    signal: AbortSignal;
  }): Promise<S3ObjectResponse>;
  put(input: {
    bucket: string;
    key: string;
    body: Uint8Array;
    contentType: Mime;
    contentLength: number;
    sha256: string;
    ifNoneMatch: "*";
    signal: AbortSignal;
  }): Promise<void>;
}>;
export class S3ObjectStoreError extends Error {
  constructor() {
    super("Object storage operation failed");
    this.name = "S3ObjectStoreError";
  }
}
function fail(): never {
  throw new S3ObjectStoreError();
}
function bucket(value: string | undefined): string {
  if (!value || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(value))
    return fail();
  return value;
}
function stageHttpAllowed(url: URL, env: Env): boolean {
  const internal =
    url.hostname === "minio" &&
    url.port === "9000" &&
    env.WEACT_ALLOW_STAGE_INTERNAL_S3 === "1";
  const external =
    url.hostname === "stage.devfor.link" && (!url.port || url.port === "9000");
  return (
    (internal || external) &&
    env.WEACT_ALLOW_STAGE_HTTP === "1" &&
    env.WEACT_DATA_SCOPE === "weact-new" &&
    env.WEACT_S3_KEY_PREFIX === "weact-new/"
  );
}
function approvedHttpsEndpoint(hostname: string): boolean {
  return (
    hostname === "stage.devfor.link" ||
    hostname === "s3.amazonaws.com" ||
    /^s3(?:\.[a-z0-9-]+|-[a-z0-9-]+)\.amazonaws\.com$/.test(hostname) ||
    /^s3\.dualstack\.[a-z0-9-]+\.amazonaws\.com$/.test(hostname) ||
    /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(hostname)
  );
}
export function parseS3ObjectStoreConfig(
  env: Env = process.env,
): S3ObjectStoreConfig {
  try {
    const raw = env.WEACT_S3_ENDPOINT;
    if (!raw || raw.length > 300 || /[\\\u0000-\u0020\u007f]/.test(raw))
      return fail();
    const url = new URL(raw);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      !["http:", "https:"].includes(url.protocol)
    )
      return fail();
    if (
      url.protocol === "https:"
        ? !approvedHttpsEndpoint(url.hostname) || !!url.port
        : !stageHttpAllowed(url, env)
    )
      return fail();
    if (env.WEACT_S3_FORCE_PATH_STYLE !== "true") return fail();
    const region = env.WEACT_S3_REGION ?? "us-east-1";
    if (!/^[a-z0-9-]{1,32}$/.test(region)) return fail();
    const accessKeyId = env.WEACT_S3_ACCESS_KEY,
      secretAccessKey = env.WEACT_S3_SECRET_KEY;
    if (
      !accessKeyId ||
      !secretAccessKey ||
      accessKeyId.length > 256 ||
      secretAccessKey.length > 512
    )
      return fail();
    const keyPrefix = env.WEACT_S3_KEY_PREFIX ?? "";
    if (
      keyPrefix !== "" &&
      (!/^[a-z0-9][a-z0-9_-]{0,62}\/$/.test(keyPrefix) ||
        keyPrefix.includes(".."))
    )
      return fail();
    const buckets = Object.freeze({
      staging: bucket(env.WEACT_S3_BUCKET_STAGING),
      originals: bucket(env.WEACT_S3_BUCKET_ORIGINALS),
      derivatives: bucket(env.WEACT_S3_BUCKET_DERIVATIVES),
    });
    const config = {
      endpoint: url.origin,
      region,
      forcePathStyle: true as const,
      keyPrefix,
      buckets,
    } as S3ObjectStoreConfig;
    Object.defineProperties(config, {
      accessKeyId: { value: accessKeyId, enumerable: false },
      secretAccessKey: { value: secretAccessKey, enumerable: false },
    });
    return Object.freeze(config);
  } catch {
    return fail();
  }
}
function expectedObjectPath(v: CmsStoredObjectReference): boolean {
  const { kind, objectKey, assetUuid, assetVersion, variant, mimeType } = v;
  if (
    !UUID.test(assetUuid) ||
    !Number.isSafeInteger(assetVersion) ||
    assetVersion < 1 ||
    typeof objectKey !== "string" ||
    objectKey.length < 1 ||
    objectKey.length > 512 ||
    objectKey.startsWith("/") ||
    objectKey.includes("\\") ||
    objectKey.split("/").some((p) => !p || p === "." || p === "..") ||
    /[?%#]/.test(objectKey)
  )
    return false;
  const ver = `v${assetVersion}`;
  if (kind === "derivatives")
    return (
      VARIANTS.includes(variant as Variant) &&
      mimeType === "image/webp" &&
      (objectKey ===
        `cms/derivatives/${assetUuid}/${ver}/webp-v1/${variant}.webp` ||
        objectKey === `derivatives/${assetUuid}/${ver}/webp-v1/${variant}.webp`)
    );
  if (kind === "originals") {
    const ext =
      mimeType === "image/jpeg"
        ? "jpg"
        : mimeType === "image/png"
          ? "png"
          : "webp";
    return (
      variant === undefined &&
      MIMES.includes(mimeType) &&
      (objectKey === `cms/originals/${assetUuid}/${ver}/source.${ext}` ||
        objectKey === `originals/${assetUuid}/${ver}/source.${ext}`)
    );
  }
  return false;
}
function validReference(v: CmsStoredObjectReference): void {
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Reflect.ownKeys(v).length !== Object.keys(v).length ||
    Object.keys(v).some(
      (k) =>
        ![
          "kind",
          "objectKey",
          "assetUuid",
          "assetVersion",
          "variant",
          "sha256",
          "mimeType",
          "byteSize",
        ].includes(k),
    ) ||
    ![
      "kind",
      "objectKey",
      "assetUuid",
      "assetVersion",
      "sha256",
      "mimeType",
      "byteSize",
    ].every((k) => Object.hasOwn(v, k)) ||
    !expectedObjectPath(v) ||
    !SHA.test(v.sha256) ||
    !Number.isSafeInteger(v.byteSize) ||
    v.byteSize < 12 ||
    v.byteSize > MAX_BYTES
  )
    fail();
}
function signature(b: Uint8Array, m: Mime): boolean {
  if (m === "image/webp")
    return (
      b.length >= 12 &&
      b[0] === 82 &&
      b[1] === 73 &&
      b[2] === 70 &&
      b[3] === 70 &&
      b[8] === 87 &&
      b[9] === 69 &&
      b[10] === 66 &&
      b[11] === 80
    );
  if (m === "image/png")
    return (
      b.length >= 8 &&
      b[0] === 137 &&
      b[1] === 80 &&
      b[2] === 78 &&
      b[3] === 71 &&
      b[4] === 13 &&
      b[5] === 10 &&
      b[6] === 26 &&
      b[7] === 10
    );
  return b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255;
}
async function boundedBytes(
  body: AsyncIterable<Uint8Array> | Uint8Array,
  max: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  if (ArrayBuffer.isView(body)) {
    if (body.byteLength > max) fail();
    return Uint8Array.from(body as Uint8Array);
  }
  const iterator = body[Symbol.asyncIterator](),
    chunks: Uint8Array[] = [];
  let size = 0,
    done = false;
  try {
    while (true) {
      const item = await abortable(iterator.next(), signal);
      if (item.done) {
        done = true;
        break;
      }
      if (!ArrayBuffer.isView(item.value)) fail();
      size += item.value.byteLength;
      if (size > max) fail();
      chunks.push(item.value);
    }
    const out = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  } finally {
    if (!done && iterator.return)
      void Promise.resolve(iterator.return()).catch(() => {});
  }
}
function length(v: number | string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const n =
    typeof v === "number" ? v : /^(?:0|[1-9][0-9]*)$/.test(v) ? Number(v) : NaN;
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_BYTES) fail();
  return n;
}
const digest = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new S3ObjectStoreError());
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}
/** Checks the legacy CMS attachment identity against its DB-resolved object manifest. */
export function assertCmsMediaIdentityReference(
  identity: CmsMediaIdentity,
  reference: CmsStoredObjectReference,
): void {
  validReference(reference);
  if (
    !identity ||
    typeof identity !== "object" ||
    Array.isArray(identity) ||
    Reflect.ownKeys(identity).length !== 7 ||
    Object.keys(identity).length !== 7 ||
    ![
      "resource",
      "id",
      "attachment",
      "uuid",
      "version",
      "sha",
      "variant",
    ].every((k) => Object.hasOwn(identity, k)) ||
    typeof identity.resource !== "string" ||
    !/^stories\.[a-z-]{1,64}$/.test(identity.resource) ||
    typeof identity.id !== "string" ||
    !/^wp:[1-9][0-9]{0,14}$/.test(identity.id) ||
    !Number.isSafeInteger(identity.attachment) ||
    identity.attachment < 1 ||
    identity.uuid !== reference.assetUuid ||
    identity.version !== reference.assetVersion ||
    identity.variant !== reference.variant ||
    identity.sha !== reference.sha256
  )
    fail();
}
/** S3-compatible private object store. Authorization and DB lookup stay above this adapter. */
export class S3ObjectStore {
  private readonly transport: S3ObjectTransport;
  private readonly config: S3ObjectStoreConfig;
  private readonly timeoutMs: number;
  constructor(input: {
    config: S3ObjectStoreConfig;
    transport?: S3ObjectTransport;
    timeoutMs?: number;
  }) {
    this.timeoutMs = input.timeoutMs ?? 5000;
    if (
      !Number.isSafeInteger(this.timeoutMs) ||
      this.timeoutMs < 1 ||
      this.timeoutMs > 60000
    )
      fail();
    this.transport = input.transport ?? new AwsS3ObjectTransport(input.config);
    this.config = input.config;
  }
  private async operation<T>(
    run: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const signal = AbortSignal.timeout(this.timeoutMs);
    try {
      return await abortable(run(signal), signal);
    } catch {
      throw new S3ObjectStoreError();
    }
  }
  async readForCmsIdentity(
    identity: CmsMediaIdentity,
    v: CmsStoredObjectReference,
  ): Promise<Uint8Array> {
    assertCmsMediaIdentityReference(identity, v);
    return this.read(v);
  }
  async read(v: CmsStoredObjectReference): Promise<Uint8Array> {
    validReference(v);
    return this.operation(async (signal) => {
      const r = await this.transport.get({
        bucket: this.config.buckets[v.kind],
        key: this.config.keyPrefix + v.objectKey,
        signal,
      });
      try {
        const declared = length(r.contentLength);
        if (
          (declared !== undefined && declared !== v.byteSize) ||
          r.contentType?.split(";", 1)[0]?.trim().toLowerCase() !== v.mimeType
        )
          fail();
        const b = await boundedBytes(
          r.body,
          Math.min(MAX_BYTES, v.byteSize),
          signal,
        );
        if (
          b.length !== v.byteSize ||
          !signature(b, v.mimeType) ||
          digest(b) !== v.sha256
        )
          fail();
        signal.throwIfAborted();
        return b;
      } finally {
        if (!ArrayBuffer.isView(r.body)) {
          const iterator = r.body[Symbol.asyncIterator]();
          if (iterator.return)
            void Promise.resolve(iterator.return()).catch(() => {});
        }
      }
    });
  }
  async write(v: CmsStoredObjectReference, body: Uint8Array): Promise<void> {
    validReference(v);
    if (
      !ArrayBuffer.isView(body) ||
      body.byteLength !== v.byteSize ||
      body.length > MAX_BYTES ||
      !signature(body, v.mimeType) ||
      digest(body) !== v.sha256
    )
      fail();
    const copy = Uint8Array.from(body);
    await this.operation(async (signal) => {
      await this.transport.put({
        bucket: this.config.buckets[v.kind],
        key: this.config.keyPrefix + v.objectKey,
        body: copy,
        contentType: v.mimeType,
        contentLength: copy.length,
        sha256: v.sha256,
        ifNoneMatch: "*",
        signal,
      });
    });
  }
}
class AwsS3ObjectTransport implements S3ObjectTransport {
  private readonly client: S3Client;
  constructor(c: S3ObjectStoreConfig) {
    this.client = new S3Client({
      endpoint: c.endpoint,
      region: c.region,
      forcePathStyle: c.forcePathStyle,
      maxAttempts: 2,
      credentials: {
        accessKeyId: c.accessKeyId,
        secretAccessKey: c.secretAccessKey,
      },
    });
  }
  async get(i: {
    bucket: string;
    key: string;
    signal: AbortSignal;
  }): Promise<S3ObjectResponse> {
    const r = await this.client.send(
      new GetObjectCommand({ Bucket: i.bucket, Key: i.key }),
      { abortSignal: i.signal },
    );
    if (!r.Body) fail();
    return {
      body: r.Body.transformToWebStream() as unknown as AsyncIterable<Uint8Array>,
      contentType: r.ContentType,
      contentLength: r.ContentLength,
    };
  }
  async put(i: {
    bucket: string;
    key: string;
    body: Uint8Array;
    contentType: Mime;
    contentLength: number;
    sha256: string;
    ifNoneMatch: "*";
    signal: AbortSignal;
  }): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: i.bucket,
        Key: i.key,
        Body: i.body,
        ContentType: i.contentType,
        ContentLength: i.contentLength,
        Metadata: { sha256: i.sha256 },
        IfNoneMatch: i.ifNoneMatch,
      }),
      { abortSignal: i.signal },
    );
  }
}
