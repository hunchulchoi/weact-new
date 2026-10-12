import { createHash } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import {
  S3ObjectStore,
  parseS3ObjectStoreConfig,
  assertCmsMediaIdentityReference,
  type S3ObjectTransport,
  type S3ObjectResponse,
  type CmsStoredObjectReference,
} from "@/infrastructure/s3-object-store";

const uuid = "a1421946-9047-4c01-b648-994433365967";
const bytes = Buffer.from("RIFF\x04\x00\x00\x00WEBP");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const reference = (
  patch: Partial<CmsStoredObjectReference> = {},
): CmsStoredObjectReference => ({
  kind: "derivatives",
  objectKey: `cms/derivatives/${uuid}/v1/webp-v1/detail_960.webp`,
  assetUuid: uuid,
  assetVersion: 1,
  variant: "detail_960",
  sha256,
  mimeType: "image/webp",
  byteSize: bytes.length,
  ...patch,
});
function transport(overrides: Partial<S3ObjectTransport> = {}) {
  return {
    get: vi.fn(
      async () =>
        ({
          body: bytes,
          contentType: "image/webp",
          contentLength: bytes.length,
        }) satisfies S3ObjectResponse,
    ),
    put: vi.fn(async () => {}),
    ...overrides,
  } as S3ObjectTransport & {
    get: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
  };
}
const env = {
  WEACT_S3_ENDPOINT: "http://minio:9000",
  WEACT_S3_REGION: "us-east-1",
  WEACT_S3_FORCE_PATH_STYLE: "true",
  WEACT_S3_ACCESS_KEY: "synthetic-access",
  WEACT_S3_SECRET_KEY: "synthetic-secret",
  WEACT_S3_BUCKET_STAGING: "weact",
  WEACT_S3_BUCKET_ORIGINALS: "weact",
  WEACT_S3_BUCKET_DERIVATIVES: "weact",
  WEACT_S3_KEY_PREFIX: "weact-new/",
  WEACT_ALLOW_STAGE_HTTP: "1",
  WEACT_ALLOW_STAGE_INTERNAL_S3: "1",
  WEACT_DATA_SCOPE: "weact-new",
  NODE_ENV: "production",
};

describe("S3 object storage configuration and exact references", () => {
  it("requires the explicit Stage internal endpoint and namespace contract", () => {
    const config = parseS3ObjectStoreConfig(env);
    expect(config).toMatchObject({
      endpoint: "http://minio:9000",
      region: "us-east-1",
      forcePathStyle: true,
      keyPrefix: "weact-new/",
    });
    expect(JSON.stringify(config)).not.toContain("synthetic-secret");
    for (const patch of [
      { WEACT_S3_ENDPOINT: undefined },
      { WEACT_S3_ENDPOINT: "http://localhost:9000" },
      { WEACT_S3_ENDPOINT: "https://unapproved-storage.example" },
      { WEACT_S3_KEY_PREFIX: "other/" },
      { WEACT_DATA_SCOPE: "other" },
      { WEACT_ALLOW_STAGE_HTTP: "0" },
      { WEACT_S3_FORCE_PATH_STYLE: "false" },
    ])
      expect(() => parseS3ObjectStoreConfig({ ...env, ...patch })).toThrow();
  });
  it.each([
    {
      WEACT_S3_ENDPOINT: "https://s3.us-east-2.amazonaws.com",
      WEACT_S3_REGION: "us-east-2",
    },
    {
      WEACT_S3_ENDPOINT:
        "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      WEACT_S3_REGION: "auto",
    },
  ])("accepts a TLS-only production S3-compatible endpoint %#", (patch) => {
    const config = parseS3ObjectStoreConfig(
      Object.assign({}, env, {
        WEACT_S3_ENDPOINT: undefined,
        WEACT_ALLOW_STAGE_HTTP: undefined,
        WEACT_ALLOW_STAGE_INTERNAL_S3: undefined,
        WEACT_DATA_SCOPE: undefined,
        WEACT_S3_KEY_PREFIX: "",
      }, patch),
    );
    expect(config).toMatchObject({
      endpoint: patch.WEACT_S3_ENDPOINT,
      region: patch.WEACT_S3_REGION,
      forcePathStyle: true,
      keyPrefix: "",
    });
  });
  it("rejects insecure or unrecognized production storage endpoints", () => {
    for (const endpoint of [
      "http://s3.us-east-2.amazonaws.com",
      "https://s3.us-east-2.amazonaws.com:9443",
      "https://attacker.amazonaws.com",
      "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com.evil.test",
      "https://r2.cloudflarestorage.com",
      "https://s3.us-east-2.amazonaws.com/other-path",
    ])
      expect(() =>
        parseS3ObjectStoreConfig({
          ...env,
          WEACT_S3_ENDPOINT: endpoint,
          WEACT_ALLOW_STAGE_HTTP: undefined,
          WEACT_ALLOW_STAGE_INTERNAL_S3: undefined,
          WEACT_DATA_SCOPE: undefined,
          WEACT_S3_KEY_PREFIX: "",
        }),
      ).toThrow();
  });
  it("binds an existing CMS attachment identity to the resolved immutable manifest", async () => {
    const t = transport(),
      store = new S3ObjectStore({
        config: parseS3ObjectStoreConfig(env),
        transport: t,
      });
    const identity = {
      resource: "stories.rescue",
      id: "wp:12",
      attachment: 91,
      uuid,
      version: 1,
      sha: sha256,
      variant: "detail_960" as const,
    };
    assertCmsMediaIdentityReference(identity, reference());
    expect(await store.readForCmsIdentity(identity, reference())).toEqual(
      new Uint8Array(bytes),
    );
    for (const patch of [
      { uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
      { version: 2 },
      { sha: "0".repeat(64) },
      { variant: "card_320" as const },
      { attachment: 0 },
    ])
      expect(() =>
        assertCmsMediaIdentityReference({ ...identity, ...patch }, reference()),
      ).toThrow();
  });
  it("reads by the exact preserved object key and returns only verified bytes", async () => {
    const t = transport(),
      store = new S3ObjectStore({
        config: parseS3ObjectStoreConfig(env),
        transport: t,
      });
    expect(await store.read(reference())).toEqual(new Uint8Array(bytes));
    expect(t.get).toHaveBeenCalledWith({
      bucket: "weact",
      key: "weact-new/cms/derivatives/" + uuid + "/v1/webp-v1/detail_960.webp",
      signal: expect.any(AbortSignal),
    });
  });
  it("reads original assets at the exact preserved original key", async () => {
    const original = Buffer.from([
      0xff, 0xd8, 0xff, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    ]);
    const originalSha = createHash("sha256").update(original).digest("hex");
    const originalRef: CmsStoredObjectReference = {
      kind: "originals",
      objectKey: `cms/originals/${uuid}/v1/source.jpg`,
      assetUuid: uuid,
      assetVersion: 1,
      sha256: originalSha,
      mimeType: "image/jpeg",
      byteSize: original.byteLength,
    };
    const t = transport({
      get: vi.fn(async () => ({
        body: original,
        contentType: "image/jpeg",
        contentLength: original.byteLength,
      })),
    });
    const store = new S3ObjectStore({
      config: parseS3ObjectStoreConfig(env),
      transport: t,
    });
    expect(await store.read(originalRef)).toEqual(new Uint8Array(original));
    expect(t.get).toHaveBeenCalledWith({
      bucket: "weact",
      key: `weact-new/cms/originals/${uuid}/v1/source.jpg`,
      signal: expect.any(AbortSignal),
    });
  });
  it("writes a bounded immutable object with content type and SHA-256 metadata", async () => {
    const t = transport(),
      store = new S3ObjectStore({
        config: parseS3ObjectStoreConfig(env),
        transport: t,
      });
    await store.write(reference(), bytes);
    expect(t.put).toHaveBeenCalledWith(
      expect.objectContaining({
        bucket: "weact",
        key:
          "weact-new/cms/derivatives/" + uuid + "/v1/webp-v1/detail_960.webp",
        body: new Uint8Array(bytes),
        contentType: "image/webp",
        sha256,
        ifNoneMatch: "*",
        signal: expect.any(AbortSignal),
      }),
    );
  });
  it.each([
    { objectKey: `cms/derivatives/${uuid}/v2/webp-v1/detail_960.webp` },
    { objectKey: `cms/originals/${uuid}/v1/source.webp` },
    { objectKey: `other/${uuid}/v1/webp-v1/detail_960.webp` },
    { objectKey: `cms/derivatives/${uuid}/v1/webp-v1/card_320.webp` },
    { assetUuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
    { variant: "card_320" as const },
    { mimeType: "image/jpeg" as const },
    { objectKey: `cms/derivatives/${uuid}/v1/webp-v1/../../private.webp` },
  ])("rejects identity and key drift before transport %#", async (patch) => {
    const t = transport(),
      store = new S3ObjectStore({
        config: parseS3ObjectStoreConfig(env),
        transport: t,
      });
    await expect(store.read(reference(patch))).rejects.toThrow();
    expect(t.get).not.toHaveBeenCalled();
  });
  it("rejects arbitrary URLs and untrusted prefixes without making a request", async () => {
    const t = transport(),
      store = new S3ObjectStore({
        config: parseS3ObjectStoreConfig(env),
        transport: t,
      });
    await expect(
      store.read(reference({ objectKey: "https://evil.test/file.webp" })),
    ).rejects.toThrow();
    await expect(
      store.read(
        reference({
          objectKey:
            "weact-new/cms/derivatives/" + uuid + "/v1/webp-v1/detail_960.webp",
        }),
      ),
    ).rejects.toThrow();
    expect(t.get).not.toHaveBeenCalled();
  });
  it("fails closed on bad object size, MIME, image signature or digest", async () => {
    const replies = [
      { body: Buffer.from("abc"), contentType: "image/webp", contentLength: 3 },
      { body: bytes, contentType: "image/jpeg", contentLength: bytes.length },
      {
        body: Buffer.from("NOT-WEBP!"),
        contentType: "image/webp",
        contentLength: 10,
      },
      {
        body: bytes,
        contentType: "image/webp",
        contentLength: bytes.length + 1,
      },
    ];
    for (const response of replies) {
      const t = transport({ get: vi.fn(async () => response) }),
        store = new S3ObjectStore({
          config: parseS3ObjectStoreConfig(env),
          transport: t,
        });
      await expect(store.read(reference())).rejects.toThrow();
    }
  });
  it("rejects writes with wrong hash, invalid WebP or oversized content before transport", async () => {
    const t = transport(),
      store = new S3ObjectStore({
        config: parseS3ObjectStoreConfig(env),
        transport: t,
      });
    await expect(
      store.write(reference({ sha256: "0".repeat(64) }), bytes),
    ).rejects.toThrow();
    await expect(
      store.write(reference(), Buffer.alloc(20 * 1024 * 1024 + 1)),
    ).rejects.toThrow();
    await expect(
      store.write(reference(), Buffer.from("not an image")),
    ).rejects.toThrow();
    expect(t.put).not.toHaveBeenCalled();
  });
  it("aborts reads and cancels a stalled response stream at the configured deadline", async () => {
    vi.useFakeTimers();
    let returned = 0;
    const stalled: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({
        next: () => new Promise<IteratorResult<Uint8Array>>(() => {}),
        return: async () => {
          returned++;
          return { done: true, value: undefined };
        },
      }),
    };
    const t = transport({
      get: vi.fn(async () => ({
        body: stalled,
        contentType: "image/webp",
        contentLength: bytes.length,
      })),
    });
    const store = new S3ObjectStore({
      config: parseS3ObjectStoreConfig(env),
      transport: t,
      timeoutMs: 25,
    });
    const pending = store.read(reference());
    await vi.advanceTimersByTimeAsync(26);
    await expect(pending).rejects.toThrow();
    expect(returned).toBeGreaterThan(0);
    vi.useRealTimers();
  });
});
