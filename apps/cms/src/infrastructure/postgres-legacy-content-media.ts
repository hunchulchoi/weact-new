import 'server-only';
import {legacyContentProjectionDigest,legacyContentRecordFromDatabaseRow} from './postgres-legacy-content-catalog';

export type LegacyContentMediaVariant = 'card_320' | 'card_640' | 'detail_960' | 'detail_1600';

export type LegacyContentMediaVariantMeta = {
  key: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
};

export type LegacyContentMediaMapping = {
  contentId: string;
  referenceOrdinal: number;
  sourceReference: Record<string, unknown>;
  documentVersion: string;
  sourceOwnerId: number;
  sourceAttachmentId: number;
  sourceAssetUuid: string;
  assetVersion: number;
  altText: string;
  rightsStatus: 'pending' | 'authorized' | 'self_created' | 'rejected';
  rightsEvidence: string | null;
  publicationStatus: 'published' | 'hidden' | 'archived';
  variants: Record<LegacyContentMediaVariant, LegacyContentMediaVariantMeta>;
};

export type LegacyContentMediaBatch = {
  version: 1;
  mappings: LegacyContentMediaMapping[];
};

export type MediaSqlClient = {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<{ rows: Row[]; rowCount?: number }>;
  release(): void;
};

export type MediaSqlPool = {
  connect(): Promise<MediaSqlClient>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const VARIANTS: readonly LegacyContentMediaVariant[] = ['card_320', 'card_640', 'detail_960', 'detail_1600'] as const;
const VARIANT_MAX_WIDTH: Record<LegacyContentMediaVariant, number> = {
  card_320: 320,
  card_640: 640,
  detail_960: 960,
  detail_1600: 1600,
};

function invalid(message = 'Invalid legacy media mapping'): never {
  const error = new Error(message);
  (error as unknown as { code: string }).code = 'SOURCE_UNAVAILABLE';
  throw error;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function validKey(key: unknown): key is string {
  if (typeof key !== 'string' || !key.startsWith('weact-new/') || key.length > 1024) return false;
  if (/[\\\u0000-\u0020\u007f?#%]/.test(key)) return false;
  const parts = key.split('/');
  return parts.every(p => p !== '' && p !== '.' && p !== '..');
}

export function parseLegacyContentMediaBatch(value: unknown): LegacyContentMediaBatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Batch must be an object');
  const batch = value as Record<string, unknown>;
  if (batch.version !== 1 || !Array.isArray(batch.mappings) || batch.mappings.length < 1 || batch.mappings.length > 10000) {
    invalid('Batch must specify version 1 and 1..10000 mappings');
  }

  const seen = new Set<string>();
  const mappings: LegacyContentMediaMapping[] = [];

  for (const m of batch.mappings) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) invalid('Mapping must be an object');
    const item = m as Record<string, unknown>;

    const contentId = String(item.contentId ?? item.content_id ?? '');
    if (!UUID.test(contentId)) invalid('Invalid contentId');

    const ordinal = Number(item.referenceOrdinal ?? item.reference_ordinal);
    if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal > 1999) invalid('Invalid referenceOrdinal');

    const key = `${contentId}:${ordinal}`;
    if (seen.has(key)) invalid(`Duplicate mapping for ${key}`);
    seen.add(key);

    const docVersion = String(item.documentVersion ?? item.document_version ?? '');
    if (!/^sha256:[0-9a-f]{64}$/.test(docVersion)) invalid('Invalid documentVersion');

    const owner = Number(item.sourceOwnerId ?? item.source_owner_id);
    if (!Number.isSafeInteger(owner) || owner < 1) invalid('Invalid sourceOwnerId');

    const attachment = Number(item.sourceAttachmentId ?? item.source_attachment_id);
    if (!Number.isSafeInteger(attachment) || attachment < 1) invalid('Invalid sourceAttachmentId');

    const assetUuid = String(item.sourceAssetUuid ?? item.source_asset_uuid ?? '');
    if (!UUID.test(assetUuid)) invalid('Invalid sourceAssetUuid');

    const assetVersion = Number(item.assetVersion ?? item.asset_version ?? 1);
    if (!Number.isSafeInteger(assetVersion) || assetVersion < 1) invalid('Invalid assetVersion');

    const rawRef = item.sourceReference ?? item.source_reference;
    if (!rawRef || typeof rawRef !== 'object' || Array.isArray(rawRef) || Object.getPrototypeOf(rawRef) !== Object.prototype || Buffer.byteLength(JSON.stringify(rawRef)) > 16384) invalid('Invalid sourceReference');
    const sourceReference = rawRef as Record<string, unknown>;

    const rightsStatus = (item.rightsStatus ?? item.rights_status ?? 'pending') as LegacyContentMediaMapping['rightsStatus'];
    if (!['pending', 'authorized', 'self_created', 'rejected'].includes(rightsStatus)) invalid('Invalid rightsStatus');

    const pubStatus = (item.publicationStatus ?? item.publication_status ?? 'hidden') as LegacyContentMediaMapping['publicationStatus'];
    if (!['published', 'hidden', 'archived'].includes(pubStatus)) invalid('Invalid publicationStatus');

    if (pubStatus === 'published' && rightsStatus === 'rejected') {
      invalid('Rejected media cannot be published');
    }

    const rightsEvidence = (item.rightsEvidence ?? item.rights_evidence ?? null) as string | null;
    if (['authorized', 'self_created'].includes(rightsStatus)) {
      if (typeof rightsEvidence !== 'string' || rightsEvidence.trim().length === 0 || Buffer.byteLength(rightsEvidence) > 4000) {
        invalid('Authorized rights require non-empty rightsEvidence');
      }
    } else if (rightsEvidence !== null && typeof rightsEvidence !== 'string') {
      invalid('Invalid rightsEvidence');
    }
    if (rightsStatus === 'rejected' && pubStatus !== 'hidden') invalid('Rejected source media must stay hidden');

    const altTextValue = item.altText ?? item.alt_text ?? item.alt ?? '';
    if (typeof altTextValue !== 'string' || Buffer.byteLength(altTextValue) > 2000) invalid('Invalid altText');
    const altText = altTextValue;
    if (Object.hasOwn(sourceReference, 'alt_text') && sourceReference.alt_text !== altText) invalid('altText does not match sourceReference');

    const rawVariants = item.variants as Record<string, unknown> | undefined;
    if (!rawVariants || typeof rawVariants !== 'object' || Array.isArray(rawVariants) || Object.keys(rawVariants).length !== VARIANTS.length || VARIANTS.some(name => !Object.hasOwn(rawVariants, name))) invalid('Invalid variants');

    const variants = {} as Record<LegacyContentMediaVariant, LegacyContentMediaVariantMeta>;
    for (const vName of VARIANTS) {
      const v = rawVariants[vName] as Record<string, unknown> | undefined;
      if (!v || typeof v !== 'object') invalid(`Missing variant ${vName}`);
      const vKey = String(v.key ?? '');
      if (!validKey(vKey)) invalid(`Invalid variant key for ${vName}`);
      const vSha = String(v.sha256 ?? '');
      if (!SHA256.test(vSha)) invalid(`Invalid variant sha256 for ${vName}`);
      const vBytes = Number(v.bytes ?? v.byte_size ?? 0);
      if (!Number.isSafeInteger(vBytes) || vBytes < 12 || vBytes > 20 * 1024 * 1024) invalid(`Invalid variant bytes for ${vName}`);
      const vWidth = Number(v.width ?? 0);
      if (!Number.isSafeInteger(vWidth) || vWidth < 1 || vWidth > VARIANT_MAX_WIDTH[vName]) invalid(`Invalid variant width for ${vName}`);
      const vHeight = Number(v.height ?? 0);
      if (!Number.isSafeInteger(vHeight) || vHeight < 1 || vHeight > 40000 || vWidth * vHeight > 40000000) invalid(`Invalid variant height for ${vName}`);

      variants[vName] = { key: vKey, sha256: vSha, bytes: vBytes, width: vWidth, height: vHeight };
    }

    mappings.push({
      contentId,
      referenceOrdinal: ordinal,
      sourceReference,
      documentVersion: docVersion,
      sourceOwnerId: owner,
      sourceAttachmentId: attachment,
      sourceAssetUuid: assetUuid,
      assetVersion,
      altText,
      rightsStatus,
      rightsEvidence,
      publicationStatus: pubStatus,
      variants,
    });
  }

  return { version: 1, mappings };
}

export class PostgresLegacyContentMediaImporter {
  constructor(private readonly pool: MediaSqlPool) {}

  async import(input: unknown): Promise<{ inserted: number; replayed: number; published: number; total: number }> {
    const batch = parseLegacyContentMediaBatch(input);
    const client = await this.pool.connect();
    let inserted = 0;
    let replayed = 0;
    let published = 0;

    try {
      await client.query('BEGIN');

      for (const m of batch.mappings) {
        // 1. Check existing catalog row for projection hash and exact source_reference
        const catRes = await client.query<Record<string, unknown>>(
          `SELECT content_id::text AS content_id,source_post_id,source_url,slug,kind,category,source_status,publication_status,
                  published_at_source,modified_at_source,title,summary,body_html,media_references,projection_sha256
           FROM weact_cms.cms_legacy_content_catalog
           WHERE content_id = $1::uuid FOR SHARE`,
          [m.contentId]
        );

        if (catRes.rows.length !== 1) {
          invalid(`Catalog record not found for content_id: ${m.contentId}`);
        }

        const catRow = catRes.rows[0]!;
        const catalog = legacyContentRecordFromDatabaseRow(catRow);
        if (catalog.publicId !== m.contentId || catRow.projection_sha256 !== m.documentVersion || legacyContentProjectionDigest(catalog) !== catRow.projection_sha256) {
          invalid(`Document version mismatch for ${m.contentId}: catalog has ${catRow.projection_sha256}, mapping has ${m.documentVersion}`);
        }

        let mediaRefs = catRow.media_references;
        if (typeof mediaRefs === 'string') {
          try { mediaRefs = JSON.parse(mediaRefs); } catch { invalid('Malformed catalog media_references'); }
        }
        if (!Array.isArray(mediaRefs) || m.referenceOrdinal >= mediaRefs.length) {
          invalid(`Reference ordinal out of bounds for ${m.contentId}: ${m.referenceOrdinal}`);
        }

        const catalogRef = mediaRefs[m.referenceOrdinal];
        if (canonical(catalogRef) !== canonical(m.sourceReference)) {
          invalid(`Source reference mismatch at ordinal ${m.referenceOrdinal} for ${m.contentId}`);
        }

        // 2. Idempotent insert into cms_legacy_public_content_media
        const v320 = m.variants.card_320;
        const v640 = m.variants.card_640;
        const v960 = m.variants.detail_960;
        const v1600 = m.variants.detail_1600;

        const insertRes = await client.query<{ content_id: string }>(
          `INSERT INTO weact_cms.cms_legacy_public_content_media (
             content_id, reference_ordinal, source_reference, document_version,
             source_owner_id, source_attachment_id, source_asset_uuid, asset_version,
             object_key_320, sha256_320, byte_size_320, width_320, height_320,
             object_key_640, sha256_640, byte_size_640, width_640, height_640,
             object_key_960, sha256_960, byte_size_960, width_960, height_960,
             object_key_1600, sha256_1600, byte_size_1600, width_1600, height_1600,
             alt_text, rights_status, rights_evidence, publication_status
           ) VALUES (
             $1::uuid, $2, $3::jsonb, $4,
             $5, $6, $7::uuid, $8,
             $9, $10, $11, $12, $13,
             $14, $15, $16, $17, $18,
             $19, $20, $21, $22, $23,
             $24, $25, $26, $27, $28,
             $29, $30, $31, $32
           )
           ON CONFLICT (content_id, reference_ordinal) DO NOTHING
           RETURNING content_id`,
          [
            m.contentId, m.referenceOrdinal, JSON.stringify(m.sourceReference), m.documentVersion,
            m.sourceOwnerId, m.sourceAttachmentId, m.sourceAssetUuid, m.assetVersion,
            v320.key, v320.sha256, v320.bytes, v320.width, v320.height,
            v640.key, v640.sha256, v640.bytes, v640.width, v640.height,
            v960.key, v960.sha256, v960.bytes, v960.width, v960.height,
            v1600.key, v1600.sha256, v1600.bytes, v1600.width, v1600.height,
            m.altText, m.rightsStatus, m.rightsEvidence, m.publicationStatus,
          ]
        );

        if (insertRes.rows.length === 1) {
          inserted++;
        } else {
          // Replay check: verify existing row matches identically
          const existingRes = await client.query<Record<string, unknown>>(
            `SELECT content_id::text AS content_id, reference_ordinal, source_reference, document_version,
                    source_owner_id, source_attachment_id, source_asset_uuid::text AS source_asset_uuid, asset_version,
                    object_key_320, sha256_320, byte_size_320, width_320, height_320,
                    object_key_640, sha256_640, byte_size_640, width_640, height_640,
                    object_key_960, sha256_960, byte_size_960, width_960, height_960,
                    object_key_1600, sha256_1600, byte_size_1600, width_1600, height_1600,
                    alt_text, rights_status, rights_evidence, publication_status
             FROM weact_cms.cms_legacy_public_content_media
             WHERE content_id = $1::uuid AND reference_ordinal = $2 FOR UPDATE`,
            [m.contentId, m.referenceOrdinal]
          );

          if (existingRes.rows.length !== 1) {
            invalid(`Failed to load existing media row for replay verification at ${m.contentId}:${m.referenceOrdinal}`);
          }

          const ex = existingRes.rows[0]!;
          let exRef = ex.source_reference;
          if (typeof exRef === 'string') {
            try { exRef = JSON.parse(exRef); } catch { invalid('Malformed existing source_reference'); }
          }

          const publishPending = ex.publication_status === 'hidden' && m.publicationStatus === 'published' && m.rightsStatus === 'pending';
          if (
            ex.content_id !== m.contentId ||
            Number(ex.reference_ordinal) !== m.referenceOrdinal ||
            canonical(exRef) !== canonical(m.sourceReference) ||
            ex.document_version !== m.documentVersion ||
            Number(ex.source_owner_id) !== m.sourceOwnerId ||
            Number(ex.source_attachment_id) !== m.sourceAttachmentId ||
            ex.source_asset_uuid !== m.sourceAssetUuid ||
            Number(ex.asset_version) !== m.assetVersion ||
            ex.object_key_320 !== v320.key || ex.sha256_320 !== v320.sha256 || Number(ex.byte_size_320) !== v320.bytes ||
            Number(ex.width_320) !== v320.width || Number(ex.height_320) !== v320.height ||
            ex.object_key_640 !== v640.key || ex.sha256_640 !== v640.sha256 || Number(ex.byte_size_640) !== v640.bytes ||
            Number(ex.width_640) !== v640.width || Number(ex.height_640) !== v640.height ||
            ex.object_key_960 !== v960.key || ex.sha256_960 !== v960.sha256 || Number(ex.byte_size_960) !== v960.bytes ||
            Number(ex.width_960) !== v960.width || Number(ex.height_960) !== v960.height ||
            ex.object_key_1600 !== v1600.key || ex.sha256_1600 !== v1600.sha256 || Number(ex.byte_size_1600) !== v1600.bytes ||
            Number(ex.width_1600) !== v1600.width || Number(ex.height_1600) !== v1600.height ||
            ex.alt_text !== m.altText ||
            ex.rights_status !== m.rightsStatus ||
            ex.rights_evidence !== m.rightsEvidence ||
            (!publishPending && ex.publication_status !== m.publicationStatus)
          ) {
            invalid(`Conflicting replay on existing media mapping at ${m.contentId}:${m.referenceOrdinal}`);
          }

          if (publishPending) {
            const updateRes = await client.query(
              `UPDATE weact_cms.cms_legacy_public_content_media
               SET publication_status = 'published'
               WHERE content_id = $1::uuid AND reference_ordinal = $2
                 AND publication_status = 'hidden' AND rights_status = 'pending'
               RETURNING content_id`,
              [m.contentId, m.referenceOrdinal]
            );
            if (updateRes.rows.length !== 1) invalid(`Could not publish pending media mapping at ${m.contentId}:${m.referenceOrdinal}`);
            published++;
          }

          replayed++;
        }
      }

      await client.query('COMMIT');
      return { inserted, replayed, published, total: batch.mappings.length };
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch {}
      throw err;
    } finally {
      client.release();
    }
  }
}
