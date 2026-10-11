import { createHash } from "node:crypto";
import { CmsSessionError } from "@/application/cms-session-resolver";
import { describe, it, expect, vi } from "vitest";
import {
  OwnedCmsMediaService,
  type OwnedCmsMediaAuthority,
  type OwnedCmsMediaStore,
  type OwnedCmsImageProcessor,
  type ProcessedCmsImage,
} from "@/application/owned-cms-media-service";
import type {
  OwnedCmsMediaRepository,
  OwnedCmsMediaManifest,
  OwnedCmsMediaDraftOwner,
  OwnedCmsMediaReceipt,
} from "@/contracts/owned-cms-media";

const actorId = "actor:one",
  draftId = "11111111-1111-4111-8111-111111111111",
  assetId = "22222222-2222-4222-8222-222222222222",
  mutationId = "33333333-3333-4333-8333-333333333333";
const source = Buffer.from("RIFF\x04\x00\x00\x00WEBP"),
  sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const owner: OwnedCmsMediaDraftOwner = {
  id: draftId,
  resource: "stories.rescue",
  authorId: actorId,
  status: "draft",
};
const image = (id = assetId): OwnedCmsMediaManifest => ({
  assetId: id,
  draftId,
  ownerActorId: actorId,
  assetVersion: 1,
  createdAt: "2026-10-11T00:00:00Z",
  original: {
    objectKey: `cms/originals/${id}/v1/source.webp`,
    sha256: sha(source),
    mimeType: "image/webp",
    byteSize: source.length,
  },
  variants: {
    card_320: {
      objectKey: `cms/derivatives/${id}/v1/webp-v1/card_320.webp`,
      sha256: "a".repeat(64),
      mimeType: "image/webp",
      byteSize: 12,
      width: 320,
      height: 320,
    },
    card_640: {
      objectKey: `cms/derivatives/${id}/v1/webp-v1/card_640.webp`,
      sha256: "b".repeat(64),
      mimeType: "image/webp",
      byteSize: 12,
      width: 640,
      height: 640,
    },
    detail_960: {
      objectKey: `cms/derivatives/${id}/v1/webp-v1/detail_960.webp`,
      sha256: "c".repeat(64),
      mimeType: "image/webp",
      byteSize: 12,
      width: 960,
      height: 600,
    },
    detail_1600: {
      objectKey: `cms/derivatives/${id}/v1/webp-v1/detail_1600.webp`,
      sha256: "d".repeat(64),
      mimeType: "image/webp",
      byteSize: 12,
      width: 1600,
      height: 1000,
    },
  },
});
function fixture(
  options: {
    owner?: OwnedCmsMediaDraftOwner | null;
    authority?: OwnedCmsMediaAuthority | null;
  } = {},
) {
  let currentOwner = options.owner === undefined ? owner : options.owner,
    stored: OwnedCmsMediaManifest | null = null,
    receipt: OwnedCmsMediaReceipt | null = null;
  const authority = {
    authorize: vi.fn(async (_token: string, _draft: string) =>
      options.authority === undefined
        ? { actorId, identityVersion: "sha256:" + "e".repeat(64) }
        : options.authority,
    ),
  };
  const repository: OwnedCmsMediaRepository = {
    transaction: async (_actor, _mutation, work) =>
      work({
        lockDraft: async () => currentOwner,
        readReceipt: async () => receipt,
        readManifest: async () => stored,
        listManifests: async () => stored ? [stored] : [],
        insert: async (manifest, next) => {
          if (stored || receipt) return false;
          stored = manifest;
          receipt = next;
          return true;
        },
      }),
  };
  const store: OwnedCmsMediaStore = { write: vi.fn(async () => {}), read: vi.fn(async () => source) };
  const processor: OwnedCmsImageProcessor = {
    process: vi.fn(async () => ({
      original: {
        bytes: source,
        mimeType: "image/webp" as const,
        extension: "webp" as const,
      },
      variants: {
        card_320: {
          bytes: source,
          mimeType: "image/webp" as const,
          width: 320,
          height: 320,
        },
        card_640: {
          bytes: source,
          mimeType: "image/webp" as const,
          width: 640,
          height: 640,
        },
        detail_960: {
          bytes: source,
          mimeType: "image/webp" as const,
          width: 960,
          height: 600,
        },
        detail_1600: {
          bytes: source,
          mimeType: "image/webp" as const,
          width: 1600,
          height: 1000,
        },
      },
    })),
  };
  const service = new OwnedCmsMediaService({
    authority,
    repository,
    store,
    processor,
    newId: () => assetId,
    now: () => "2026-10-11T00:00:00Z",
  });
  return {
    service,
    authority,
    repository,
    store,
    processor,
    setOwner: (v: OwnedCmsMediaDraftOwner | null) => {
      currentOwner = v;
    },
    getStored: () => stored,
    getReceipt: () => receipt,
  };
}
describe("owned CMS media upload and finalization", () => {
  it("lists only ready media owned by the authenticated draft author", async () => {
    const f = fixture();
    await f.service.upload({ token: "a".repeat(64), draftId, mutationId, mimeType: "image/webp", bytes: source });
    await expect(f.service.list({ token: "a".repeat(64), draftId })).resolves.toEqual({
      draftId, items: [{ assetId, assetVersion: 1, createdAt: "2026-10-11T00:00:00Z", rightsStatus: "pending", variants: {
        card_320: { sha256: sha(source), width: 320, height: 320, byteSize: 12 },
        card_640: { sha256: sha(source), width: 640, height: 640, byteSize: 12 },
        detail_960: { sha256: sha(source), width: 960, height: 600, byteSize: 12 },
        detail_1600: { sha256: sha(source), width: 1600, height: 1000, byteSize: 12 },
      } }], hasMore: false });
    f.setOwner(null);
    await expect(f.service.list({ token: "a".repeat(64), draftId })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("stores four immutable private variants and returns no keys or URLs", async () => {
    const f = fixture(),
      result = await f.service.upload({
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp",
        bytes: source,
      });
    expect(result).toMatchObject({
      assetId,
      assetVersion: 1,
      processingStatus: "ready",
      rightsStatus: "pending",
      replayed: false,
    });
    expect(Object.keys(result.variants).sort()).toEqual([
      "card_320",
      "card_640",
      "detail_1600",
      "detail_960",
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /objectKey|https?:\/\/|ownerActorId/,
    );
    expect(f.store.write).toHaveBeenCalledTimes(5);
    expect(f.getStored()?.assetId).toBe(assetId);
    expect(f.getReceipt()?.requestHash).toBe(
      "sha256:" + sha(Buffer.concat([Buffer.from("image/webp\0"), source])),
    );
  });
  it("replays the same owner mutation without reprocessing or rewriting objects", async () => {
    const f = fixture(),
      input = {
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp" as const,
        bytes: source,
      };
    const first = await f.service.upload(input),
      second = await f.service.upload(input);
    expect(second).toEqual({ ...first, replayed: true });
    expect(f.processor.process).toHaveBeenCalledTimes(1);
    expect(f.store.write).toHaveBeenCalledTimes(5);
  });
  it("rejects a reused mutation id with different bytes", async () => {
    const f = fixture(),
      input = {
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp" as const,
        bytes: source,
      };
    await f.service.upload(input);
    await expect(
      f.service.upload({
        ...input,
        bytes: Buffer.from([82, 73, 70, 70, 5, 0, 0, 0, 87, 69, 66, 80]),
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("does not infer admin or edit grants: a valid session must own the current draft", async () => {
    const f = fixture({ owner: { ...owner, authorId: "actor:other" } });
    await expect(
      f.service.upload({
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp",
        bytes: source,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(f.processor.process).not.toHaveBeenCalled();
    expect(f.store.write).not.toHaveBeenCalled();
  });
  it("rejects missing/trash drafts and stale authority before storage", async () => {
    for (const currentOwner of [
      null,
      { ...owner, status: "trash" } as unknown as OwnedCmsMediaDraftOwner,
    ]) {
      const f = fixture({ owner: currentOwner });
      await expect(
        f.service.upload({
          token: "a".repeat(64),
          draftId,
          mutationId,
          mimeType: "image/webp",
          bytes: source,
        }),
      ).rejects.toThrow();
      expect(f.store.write).not.toHaveBeenCalled();
    }
    const stale = fixture({ authority: null });
    await expect(
      stale.service.upload({
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp",
        bytes: source,
      }),
    ).rejects.toThrow();
    expect(stale.store.write).not.toHaveBeenCalled();
  });
  it("keeps expired or revoked current sessions as authentication failures", async () => {
    const f = fixture();
    f.authority.authorize.mockRejectedValueOnce(new CmsSessionError("AUTH_REQUIRED"));
    await expect(f.service.upload({ token: "a".repeat(64), draftId, mutationId, mimeType: "image/webp", bytes: source })).rejects.toMatchObject({ code: "AUTH_REQUIRED", status: 401 });
    expect(f.store.write).not.toHaveBeenCalled();
  });
  it("rechecks current session and owner immediately before manifest commit", async () => {
    const f = fixture();
    vi.mocked(f.authority.authorize)
      .mockImplementationOnce(async () => ({
        actorId,
        identityVersion: "sha256:" + "e".repeat(64),
      }))
      .mockImplementationOnce(async () => null);
    await expect(
      f.service.upload({
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp",
        bytes: source,
      }),
    ).rejects.toThrow();
    expect(f.getStored()).toBeNull();
  });
  it("rejects malformed media bytes and processor manifests", async () => {
    const bad = fixture();
    await expect(
      bad.service.upload({
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/jpeg",
        bytes: source,
      }),
    ).rejects.toThrow();
    expect(bad.store.write).not.toHaveBeenCalled();
    const invalid = fixture();
    vi.mocked(invalid.processor.process).mockResolvedValueOnce({
      original: { bytes: source, mimeType: "image/webp", extension: "webp" },
      variants: {
        card_320: { bytes: source, mimeType: "image/webp", width: 320, height: 320 },
        card_640: { bytes: source, mimeType: "image/webp", width: 640, height: 640 },
        detail_960: { bytes: source, mimeType: "image/webp", width: 960, height: 600 },
        detail_1600: { bytes: source, mimeType: "image/webp", width: 40000, height: 1000 },
      },
    } satisfies ProcessedCmsImage);
    await expect(
      invalid.service.upload({
        token: "a".repeat(64),
        draftId,
        mutationId,
        mimeType: "image/webp",
        bytes: source,
      }),
    ).rejects.toThrow();
    expect(invalid.store.write).not.toHaveBeenCalled();
  });
  it("serves a verified derivative only to the current owner of its draft", async () => {
    const f=fixture();
    await f.service.upload({token:"a".repeat(64),draftId,mutationId,mimeType:"image/webp",bytes:source});
    expect(source.length).toBe(12);expect(f.getStored()?.variants.detail_960.byteSize).toBe(source.length);expect(f.getStored()?.variants.detail_960.sha256).toBe(sha(source));
    const response=await f.service.read({token:"a".repeat(64),assetId,variant:"detail_960",sha256:sha(source)});
    expect(response).toEqual({bytes:Uint8Array.from(source),mimeType:"image/webp",sha256:sha(source),width:960,height:600});
    expect(f.store.read).toHaveBeenCalledWith(expect.objectContaining({kind:"derivatives",assetUuid:assetId,variant:"detail_960",sha256:sha(source)}));
  });
  it("refuses foreign, non-draft, wrong-digest and invalid-variant reads before object storage", async () => {
    const f=fixture();
    await f.service.upload({token:"a".repeat(64),draftId,mutationId,mimeType:"image/webp",bytes:source});
    await expect(f.service.read({token:"a".repeat(64),assetId,variant:"detail_960",sha256:"f".repeat(64)})).rejects.toMatchObject({code:"CONFLICT"});
    await expect(f.service.read({token:"a".repeat(64),assetId,variant:"bad" as "detail_960",sha256:sha(source)})).rejects.toMatchObject({code:"INVALID_REQUEST"});
    f.setOwner({...owner,authorId:"actor:other"});
    await expect(f.service.read({token:"a".repeat(64),assetId,variant:"detail_960",sha256:sha(source)})).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(f.store.read).not.toHaveBeenCalled();
  });
});
