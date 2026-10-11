import { createHash, randomUUID } from "node:crypto";
import { CmsSessionError } from "./cms-session-resolver";
import type { CmsStoredObjectReference } from "../infrastructure/s3-object-store";
import {
  OWNED_DRAFT_RESOURCES,
  type OwnedDraftResource,
} from "../contracts/owned-cms-draft";
import {
  OWNED_CMS_MEDIA_VARIANTS,
  type OwnedCmsMediaDraftOwner,
  type OwnedCmsMediaManifest,
  type OwnedCmsMediaLibrary,
  type OwnedCmsMediaMime,
  type OwnedCmsMediaReceipt,
  type OwnedCmsMediaRepository,
  type OwnedCmsMediaVariant,
} from "../contracts/owned-cms-media";

const MAX_BYTES = 20 * 1024 * 1024,
  UUID =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  TOKEN = /^[a-f0-9]{64}$/,
  SHA = /^[a-f0-9]{64}$/;
export class OwnedCmsMediaError extends Error {
  constructor(
    public readonly code:
      | "INVALID_REQUEST"
      | "AUTH_REQUIRED"
      | "FORBIDDEN"
      | "CONFLICT"
      | "SOURCE_UNAVAILABLE",
  ) {
    super("Owned CMS media operation failed");
    this.name = "OwnedCmsMediaError";
  }
  get status() {
    return {
      INVALID_REQUEST: 400,
      AUTH_REQUIRED: 401,
      FORBIDDEN: 403,
      CONFLICT: 409,
      SOURCE_UNAVAILABLE: 503,
    }[this.code];
  }
}
function fail(
  code: ConstructorParameters<
    typeof OwnedCmsMediaError
  >[0] = "SOURCE_UNAVAILABLE",
): never {
  throw new OwnedCmsMediaError(code);
}
export type OwnedCmsMediaAuthority = {
  actorId: string;
  identityVersion: string;
};
export interface OwnedCmsMediaAuthorityPort {
  authorize(
    token: string,
    draftId?: string,
  ): Promise<OwnedCmsMediaAuthority | null>;
}
export type ProcessedCmsImage = {
  original: {
    bytes: Uint8Array;
    mimeType: OwnedCmsMediaMime;
    extension: "jpg" | "png" | "webp";
  };
  variants: Record<
    OwnedCmsMediaVariant,
    { bytes: Uint8Array; mimeType: "image/webp"; width: number; height: number }
  >;
};
export interface OwnedCmsImageProcessor {
  process(
    bytes: Uint8Array,
    mimeType: OwnedCmsMediaMime,
  ): Promise<ProcessedCmsImage>;
}
export interface OwnedCmsMediaStore {
  write(reference: CmsStoredObjectReference, bytes: Uint8Array): Promise<void>;
  read?(reference: CmsStoredObjectReference): Promise<Uint8Array>;
}
export type OwnedCmsMediaReadResult={bytes:Uint8Array;mimeType:'image/webp';sha256:string;width:number;height:number};
export type OwnedCmsMediaUploadInput = {
  token: string;
  draftId: string;
  mutationId: string;
  mimeType: OwnedCmsMediaMime;
  bytes: Uint8Array;
};
export type OwnedCmsMediaUploadResult = {
  assetId: string;
  assetVersion: 1;
  processingStatus: "ready";
  rightsStatus: "pending";
  replayed: boolean;
  variants: Record<
    OwnedCmsMediaVariant,
    { sha256: string; width: number; height: number; byteSize: number }
  >;
};
type Ports = {
  authority: OwnedCmsMediaAuthorityPort;
  repository: OwnedCmsMediaRepository;
  store: OwnedCmsMediaStore;
  processor: OwnedCmsImageProcessor;
  newId?: () => string;
  now?: () => string;
};
function actor(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    !value.isWellFormed() ||
    [...value].length > 128 ||
    Buffer.byteLength(value) > 512 ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    return fail();
  return value;
}
function authority(value: unknown): OwnedCmsMediaAuthority {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Reflect.ownKeys(value).length !== 2
  )
    return fail("AUTH_REQUIRED");
  const row = value as Record<string, unknown>;
  if (
    typeof row.identityVersion !== "string" ||
    !/^sha256:[a-f0-9]{64}$/.test(row.identityVersion)
  )
    return fail();
  return { actorId: actor(row.actorId), identityVersion: row.identityVersion };
}
function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function date(value: string): string {
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().replace(".000Z", "Z") !== value
  )
    return fail();
  return value;
}
function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
function requestHash(mimeType: OwnedCmsMediaMime, bytes: Uint8Array): string {
  return (
    "sha256:" +
    createHash("sha256")
      .update(mimeType)
      .update("\0")
      .update(bytes)
      .digest("hex")
  );
}
function header(bytes: Uint8Array, mime: OwnedCmsMediaMime): boolean {
  if (mime === "image/webp")
    return (
      bytes.length >= 12 &&
      bytes[0] === 82 &&
      bytes[1] === 73 &&
      bytes[2] === 70 &&
      bytes[3] === 70 &&
      bytes[8] === 87 &&
      bytes[9] === 69 &&
      bytes[10] === 66 &&
      bytes[11] === 80
    );
  if (mime === "image/png")
    return (
      bytes.length >= 8 &&
      bytes[0] === 137 &&
      bytes[1] === 80 &&
      bytes[2] === 78 &&
      bytes[3] === 71 &&
      bytes[4] === 13 &&
      bytes[5] === 10 &&
      bytes[6] === 26 &&
      bytes[7] === 10
    );
  return (
    bytes.length >= 3 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255
  );
}
function input(value: unknown): OwnedCmsMediaUploadInput {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Reflect.ownKeys(value).length !== 5
  )
    return fail("INVALID_REQUEST");
  const row = value as Record<string, unknown>;
  if (
    !["token", "draftId", "mutationId", "mimeType", "bytes"].every((k) =>
      Object.hasOwn(row, k),
    ) ||
    typeof row.token !== "string" ||
    !TOKEN.test(row.token) ||
    typeof row.draftId !== "string" ||
    !UUID.test(row.draftId) ||
    typeof row.mutationId !== "string" ||
    !UUID.test(row.mutationId) ||
    !["image/jpeg", "image/png", "image/webp"].includes(
      row.mimeType as string,
    ) ||
    !ArrayBuffer.isView(row.bytes)
  )
    return fail("INVALID_REQUEST");
  const bytes = Uint8Array.from(row.bytes as Uint8Array);
  if (
    bytes.length < 12 ||
    bytes.length > MAX_BYTES ||
    !header(bytes, row.mimeType as OwnedCmsMediaMime)
  )
    return fail("INVALID_REQUEST");
  return {
    token: row.token,
    draftId: row.draftId,
    mutationId: row.mutationId,
    mimeType: row.mimeType as OwnedCmsMediaMime,
    bytes,
  };
}
function owner(
  value: unknown,
  draftId: string,
  actorId: string,
): OwnedCmsMediaDraftOwner {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail("FORBIDDEN");
  const row = value as Record<string, unknown>;
  if (
    row.id !== draftId ||
    row.authorId !== actorId ||
    row.status !== "draft" ||
    !OWNED_DRAFT_RESOURCES.includes(row.resource as OwnedDraftResource)
  )
    return fail("FORBIDDEN");
  return {
    id: draftId,
    resource: row.resource as OwnedDraftResource,
    authorId: actorId,
    status: "draft",
  };
}
function storedManifest(
  value: unknown,
  draftId: string,
  actorId: string,
): OwnedCmsMediaManifest {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail();
  const row = value as Record<string, unknown>;
  if (
    !UUID.test(String(row.assetId)) ||
    row.draftId !== draftId ||
    row.ownerActorId !== actorId ||
    row.assetVersion !== 1 ||
    typeof row.createdAt !== "string"
  )
    return fail();
  date(row.createdAt);
  const original = row.original as Record<string, unknown> | null;
  if (
    !original ||
    typeof original !== "object" ||
    !SHA.test(String(original.sha256)) ||
    !Number.isSafeInteger(original.byteSize) ||
    (original.byteSize as number) < 12 ||
    (original.byteSize as number) > MAX_BYTES ||
    !["image/jpeg", "image/png", "image/webp"].includes(
      original.mimeType as string,
    ) ||
    original.objectKey !==
      `cms/originals/${row.assetId}/v1/source.${original.mimeType === "image/jpeg" ? "jpg" : original.mimeType === "image/png" ? "png" : "webp"}`
  )
    return fail();
  const variants = row.variants as Record<string, unknown> | null;
  if (
    !variants ||
    typeof variants !== "object" ||
    Reflect.ownKeys(variants).length !== 4
  )
    return fail();
  const clean = {} as OwnedCmsMediaManifest["variants"];
  for (const variant of OWNED_CMS_MEDIA_VARIANTS) {
    const v = variants[variant] as Record<string, unknown> | undefined;
    if (
      !v ||
      v.mimeType !== "image/webp" ||
      !SHA.test(String(v.sha256)) ||
      !Number.isSafeInteger(v.byteSize) ||
      (v.byteSize as number) < 12 ||
      (v.byteSize as number) > MAX_BYTES ||
      !Number.isSafeInteger(v.width) ||
      (v.width as number) < 1 ||
      (v.width as number) > 1600 ||
      !Number.isSafeInteger(v.height) ||
      (v.height as number) < 1 ||
      (v.height as number) > 16384 ||
      (v.width as number) * (v.height as number) > 40000000 ||
      v.objectKey !==
        `cms/derivatives/${row.assetId}/v1/webp-v1/${variant}.webp`
    )
      return fail();
    clean[variant] = {
      objectKey: v.objectKey as string,
      sha256: v.sha256 as string,
      mimeType: "image/webp",
      byteSize: v.byteSize as number,
      width: v.width as number,
      height: v.height as number,
    };
  }
  return {
    assetId: row.assetId as string,
    draftId,
    ownerActorId: actorId,
    assetVersion: 1,
    createdAt: row.createdAt,
    original: {
      objectKey: original.objectKey as string,
      sha256: original.sha256 as string,
      mimeType: original.mimeType as OwnedCmsMediaMime,
      byteSize: original.byteSize as number,
    },
    variants: clean,
  };
}
function processed(
  value: unknown,
  mime: OwnedCmsMediaMime,
): ProcessedCmsImage {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail();
  const row = value as Record<string, unknown>,
    original = row.original as Record<string, unknown> | null,
    variants = row.variants as Record<string, unknown> | null;
  if (!original || !variants || Reflect.ownKeys(variants).length !== 4)
    return fail();
  const extensions: Record<OwnedCmsMediaMime, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  if (
    original.mimeType !== mime ||
    original.extension !== extensions[mime] ||
    !ArrayBuffer.isView(original.bytes)
  )
    return fail();
  const originalBytes = Uint8Array.from(original.bytes as Uint8Array);
  if (
    originalBytes.length < 12 ||
    originalBytes.length > MAX_BYTES ||
    !header(originalBytes, mime)
  )
    return fail();
  const clean = {} as ProcessedCmsImage["variants"];
  for (const variant of OWNED_CMS_MEDIA_VARIANTS) {
    const item = variants[variant] as Record<string, unknown> | undefined;
    if (
      !item ||
      item.mimeType !== "image/webp" ||
      !ArrayBuffer.isView(item.bytes) ||
      !Number.isSafeInteger(item.width) ||
      (item.width as number) < 1 ||
      (item.width as number) > 1600 ||
      !Number.isSafeInteger(item.height) ||
      (item.height as number) < 1 ||
      (item.height as number) > 16384 ||
      (item.width as number) * (item.height as number) > 40000000
    )
      return fail();
    const bytes = Uint8Array.from(item.bytes as Uint8Array);
    if (
      bytes.length < 12 ||
      bytes.length > MAX_BYTES ||
      !header(bytes, "image/webp")
    )
      return fail();
    clean[variant] = {
      bytes,
      mimeType: "image/webp",
      width: item.width as number,
      height: item.height as number,
    };
  }
  return {
    original: {
      bytes: originalBytes,
      mimeType: mime,
      extension: extensions[mime] as ProcessedCmsImage["original"]["extension"],
    },
    variants: clean,
  };
}
function dto(
  manifest: OwnedCmsMediaManifest,
  replayed: boolean,
): OwnedCmsMediaUploadResult {
  const variants = {} as OwnedCmsMediaUploadResult["variants"];
  for (const name of OWNED_CMS_MEDIA_VARIANTS) {
    const v = manifest.variants[name];
    variants[name] = {
      sha256: v.sha256,
      width: v.width,
      height: v.height,
      byteSize: v.byteSize,
    };
  }
  return {
    assetId: manifest.assetId,
    assetVersion: 1,
    processingStatus: "ready",
    rightsStatus: "pending",
    replayed,
    variants,
  };
}
function receipt(
  value: unknown,
  actorId: string,
  draftId: string,
  mutationId: string,
): OwnedCmsMediaReceipt {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail();
  const row = value as Record<string, unknown>;
  if (
    row.actorId !== actorId ||
    row.draftId !== draftId ||
    row.mutationId !== mutationId ||
    !/^sha256:[a-f0-9]{64}$/.test(String(row.requestHash)) ||
    !UUID.test(String(row.assetId))
  )
    return fail();
  return row as OwnedCmsMediaReceipt;
}
function reference(
  manifest: OwnedCmsMediaManifest,
  variant?: OwnedCmsMediaVariant,
): CmsStoredObjectReference {
  if (variant) {
    const row = manifest.variants[variant];
    return {
      kind: "derivatives",
      objectKey: row.objectKey,
      assetUuid: manifest.assetId,
      assetVersion: 1,
      variant,
      sha256: row.sha256,
      mimeType: "image/webp",
      byteSize: row.byteSize,
    };
  }
  return {
    kind: "originals",
    objectKey: manifest.original.objectKey,
    assetUuid: manifest.assetId,
    assetVersion: 1,
    sha256: manifest.original.sha256,
    mimeType: manifest.original.mimeType,
    byteSize: manifest.original.byteSize,
  };
}
function readInput(value:unknown):{token:string;assetId:string;variant:OwnedCmsMediaVariant;sha256:string}{
 if(!value||typeof value!=='object'||Array.isArray(value)||Reflect.ownKeys(value).length!==4)return fail('INVALID_REQUEST');
 const row=value as Record<string,unknown>;
 if(!['token','assetId','variant','sha256'].every(key=>Object.hasOwn(row,key))||typeof row.token!=='string'||!TOKEN.test(row.token)||typeof row.assetId!=='string'||!UUID.test(row.assetId)||!OWNED_CMS_MEDIA_VARIANTS.includes(row.variant as OwnedCmsMediaVariant)||typeof row.sha256!=='string'||!SHA.test(row.sha256))return fail('INVALID_REQUEST');
 return {token:row.token,assetId:row.assetId,variant:row.variant as OwnedCmsMediaVariant,sha256:row.sha256};
}
function listInput(value:unknown):{token:string;draftId:string}{
 if(!value||typeof value!=='object'||Array.isArray(value)||Reflect.ownKeys(value).length!==2)return fail('INVALID_REQUEST');
 const row=value as Record<string,unknown>;
 if(!['token','draftId'].every(key=>Object.hasOwn(row,key))||typeof row.token!=='string'||!TOKEN.test(row.token)||typeof row.draftId!=='string'||!UUID.test(row.draftId))return fail('INVALID_REQUEST');
 return {token:row.token,draftId:row.draftId};
}
export class OwnedCmsMediaService {
  constructor(private readonly ports: Ports) {}
  private async authorize(
    token: string,
    draftId?: string,
    expected?: OwnedCmsMediaAuthority,
  ) {
    let current: OwnedCmsMediaAuthority;
    try {
      const raw = await this.ports.authority.authorize(token, draftId);
      if (raw === null) fail("FORBIDDEN");
      current = authority(raw);
    } catch (error) {
      if (error instanceof OwnedCmsMediaError) throw error;
      if (error instanceof CmsSessionError && error.code === "AUTH_REQUIRED")
        fail("AUTH_REQUIRED");
      fail("SOURCE_UNAVAILABLE");
    }
    if (expected && !same(current, expected)) fail("FORBIDDEN");
    return current;
  }
  async upload(value: unknown): Promise<OwnedCmsMediaUploadResult> {
    const command = input(value),
      hash = requestHash(command.mimeType, command.bytes),
      initial = await this.authorize(command.token, command.draftId);
    try {
      const replay = await this.ports.repository.transaction(
        initial.actorId,
        command.mutationId,
        async (tx) => {
          owner(
            await tx.lockDraft(command.draftId),
            command.draftId,
            initial.actorId,
          );
          const raw = await tx.readReceipt(initial.actorId, command.mutationId);
          if (raw === null) return null;
          const saved = receipt(
            raw,
            initial.actorId,
            command.draftId,
            command.mutationId,
          );
          if (saved.requestHash !== hash) fail("CONFLICT");
          const manifest = storedManifest(
            await tx.readManifest(saved.assetId),
            command.draftId,
            initial.actorId,
          );
          return manifest;
        },
      );
      await this.authorize(command.token, command.draftId, initial);
      if (replay)
        return dto(
          storedManifest(replay, command.draftId, initial.actorId),
          true,
        );
      const output = processed(
        await this.ports.processor.process(command.bytes, command.mimeType),
        command.mimeType,
      ),
        assetId = this.ports.newId?.() ?? crypto.randomUUID();
      if (!UUID.test(assetId)) fail();
      const createdAt = date(
          this.ports.now?.() ??
            new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        ),
        ext = output.original.extension;
      const manifest: OwnedCmsMediaManifest = {
        assetId,
        draftId: command.draftId,
        ownerActorId: initial.actorId,
        assetVersion: 1,
        createdAt,
        original: {
          objectKey: `cms/originals/${assetId}/v1/source.${ext}`,
          sha256: digest(output.original.bytes),
          mimeType: output.original.mimeType,
          byteSize: output.original.bytes.byteLength,
        },
        variants: {} as OwnedCmsMediaManifest["variants"],
      };
      for (const variant of OWNED_CMS_MEDIA_VARIANTS) {
        const item = output.variants[variant];
        manifest.variants[variant] = {
          objectKey: `cms/derivatives/${assetId}/v1/webp-v1/${variant}.webp`,
          sha256: digest(item.bytes),
          mimeType: "image/webp",
          byteSize: item.bytes.byteLength,
          width: item.width,
          height: item.height,
        };
      }
      storedManifest(manifest, command.draftId, initial.actorId);
      await this.ports.store.write(reference(manifest), output.original.bytes);
      for (const variant of OWNED_CMS_MEDIA_VARIANTS)
        await this.ports.store.write(
          reference(manifest, variant),
          output.variants[variant].bytes,
        );
      await this.authorize(command.token, command.draftId, initial);
      const saved = await this.ports.repository.transaction(
        initial.actorId,
        command.mutationId,
        async (tx) => {
          owner(
            await tx.lockDraft(command.draftId),
            command.draftId,
            initial.actorId,
          );
          const raced = await tx.readReceipt(
            initial.actorId,
            command.mutationId,
          );
          if (raced !== null) {
            const prior = receipt(
              raced,
              initial.actorId,
              command.draftId,
              command.mutationId,
            );
            if (prior.requestHash !== hash) fail("CONFLICT");
            return storedManifest(
              await tx.readManifest(prior.assetId),
              command.draftId,
              initial.actorId,
            );
          }
          const row: OwnedCmsMediaReceipt = {
            actorId: initial.actorId,
            draftId: command.draftId,
            mutationId: command.mutationId,
            requestHash: hash,
            assetId,
          };
          if ((await tx.insert(manifest, row)) !== true) fail("CONFLICT");
          return storedManifest(
            await tx.readManifest(assetId),
            command.draftId,
            initial.actorId,
          );
        },
      );
      await this.authorize(command.token, command.draftId, initial);
      if (!same(saved, manifest)) fail();
      return dto(saved, false);
    } catch (error) {
      if (error instanceof OwnedCmsMediaError) throw error;
      fail("SOURCE_UNAVAILABLE");
    }
  }
  async read(value:unknown):Promise<OwnedCmsMediaReadResult>{
    const command=readInput(value),initial=await this.authorize(command.token);
    try{
      const manifest=await this.ports.repository.transaction(initial.actorId,randomUUID(),async tx=>{
        const raw=await tx.readManifest(command.assetId);
        if(raw===null)fail('FORBIDDEN');
        if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof (raw as Record<string,unknown>).draftId!=='string')fail('SOURCE_UNAVAILABLE');
        const draftId=(raw as Record<string,unknown>).draftId as string;
        if(!UUID.test(draftId))fail('SOURCE_UNAVAILABLE');
        const stored=storedManifest(raw,draftId,initial.actorId);
        owner(await tx.lockDraft(draftId),draftId,initial.actorId);
        const variant=stored.variants[command.variant];
        if(variant.sha256!==command.sha256)fail('CONFLICT');
        return stored;
      });
      await this.authorize(command.token,manifest.draftId,initial);
      if(typeof this.ports.store.read!=='function')fail('SOURCE_UNAVAILABLE');
      const selected=manifest.variants[command.variant],bytes=await this.ports.store.read(reference(manifest,command.variant));
      if(!ArrayBuffer.isView(bytes)||Object.prototype.toString.call(bytes)!=='[object Uint8Array]'||bytes.byteLength!==selected.byteSize)fail('SOURCE_UNAVAILABLE');
      const clean=Uint8Array.from(bytes as Uint8Array);
      if(!header(clean,'image/webp')||digest(clean)!==selected.sha256)fail('SOURCE_UNAVAILABLE');
      // Do not serve after the draft was published, revoked or lost by its owner
      // while the object store request was in flight.
      await this.ports.repository.transaction(initial.actorId,randomUUID(),async tx=>{
        owner(await tx.lockDraft(manifest.draftId),manifest.draftId,initial.actorId);
        const raw=await tx.readManifest(command.assetId),current=storedManifest(raw,manifest.draftId,initial.actorId);
        if(!same(current,manifest)||current.variants[command.variant].sha256!==command.sha256)fail('CONFLICT');
      });
      await this.authorize(command.token,manifest.draftId,initial);
      return {bytes:clean,mimeType:'image/webp',sha256:selected.sha256,width:selected.width,height:selected.height};
    }catch(error){if(error instanceof OwnedCmsMediaError)throw error;fail('SOURCE_UNAVAILABLE');}
  }
  async list(value:unknown):Promise<OwnedCmsMediaLibrary>{
    const command=listInput(value),initial=await this.authorize(command.token,command.draftId);
    try{
      const rows=await this.ports.repository.transaction(initial.actorId,randomUUID(),async tx=>{
        owner(await tx.lockDraft(command.draftId),command.draftId,initial.actorId);
        const listed=await tx.listManifests(command.draftId,initial.actorId,51);
        if(!Array.isArray(listed)||listed.length>51)fail();
        const ids=new Set<string>();
        return listed.map(raw=>{
          const manifest=storedManifest(raw,command.draftId,initial.actorId);
          if(ids.has(manifest.assetId))fail();ids.add(manifest.assetId);return manifest;
        });
      });
      await this.authorize(command.token,command.draftId,initial);
      const hasMore=rows.length>50,items=rows.slice(0,50).map(manifest=>({
        assetId:manifest.assetId,assetVersion:manifest.assetVersion,createdAt:manifest.createdAt,rightsStatus:'pending' as const,
        variants:Object.fromEntries(OWNED_CMS_MEDIA_VARIANTS.map(name=>{const variant=manifest.variants[name];return [name,{sha256:variant.sha256,width:variant.width,height:variant.height,byteSize:variant.byteSize}];})) as OwnedCmsMediaLibrary['items'][number]['variants'],
      }));
      return {draftId:command.draftId,items,hasMore};
    }catch(error){if(error instanceof OwnedCmsMediaError)throw error;fail('SOURCE_UNAVAILABLE');}
  }
}
