import 'server-only';

export type LegacyAnimalMediaMapping = {
  publicId: string;
  position: number;
  sourceMediaId: number;
  assetId: string;
  assetVersion: number;
  sourceObjectKey: string;
  objectKey320: string;
  objectKey640: string;
  sha256320: string;
  sha256640: string;
  width320: number;
  height320: number;
  width640: number;
  height640: number;
  altText: string;
  rightsStatus: 'authorized' | 'self_created' | 'pending' | 'rejected';
  rightsEvidence: string | null;
  publicationStatus: 'published' | 'hidden' | 'archived';
};

export type LegacyAnimalMediaBatch = {
  version: 1;
  mappings: LegacyAnimalMediaMapping[];
};

export type AnimalMediaSqlClient = {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<{ rows: Row[]; rowCount?: number }>;
  release(): void;
};

export type AnimalMediaSqlPool = {
  connect(): Promise<AnimalMediaSqlClient>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const KEY_PATTERN = /^weact-new\/[A-Za-z0-9._/-]{1,1023}$/;

function invalid(message = 'Invalid legacy animal media mapping'): never {
  const error = new Error(message);
  (error as unknown as { code: string }).code = 'SOURCE_UNAVAILABLE';
  throw error;
}

function validKey(key: unknown): key is string {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key) || key.length > 1024) return false;
  if (/[\\\u0000-\u0020\u007f?#%]/.test(key) || key.includes('//')) return false;
  const parts = key.split('/');
  return parts.every(p => p !== '' && p !== '.' && p !== '..');
}

export function parseLegacyAnimalMediaBatch(value: unknown): LegacyAnimalMediaBatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Batch must be an object');
  const batch = value as Record<string, unknown>;
  if (batch.version !== 1 || !Array.isArray(batch.mappings) || batch.mappings.length < 1 || batch.mappings.length > 10000) {
    invalid('Batch must specify version 1 and 1..10000 mappings');
  }

  const seenPk = new Set<string>();
  const seenMediaId = new Set<number>();
  const seenAsset = new Set<string>();
  const animalPositions = new Map<string, Set<number>>();
  const mappings: LegacyAnimalMediaMapping[] = [];

  for (const m of batch.mappings) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) invalid('Mapping must be an object');
    const item = m as Record<string, unknown>;

    const publicId = String(item.publicId ?? item.public_id ?? '');
    if (!UUID.test(publicId)) invalid('Invalid publicId');

    const position = Number(item.position);
    if (!Number.isSafeInteger(position) || position < 0 || position > 39) invalid('Invalid position');

    const pkKey = `${publicId}:${position}`;
    if (seenPk.has(pkKey)) invalid(`Duplicate mapping for ${pkKey}`);
    seenPk.add(pkKey);

    const sourceMediaId = Number(item.sourceMediaId ?? item.source_media_id);
    if (!Number.isSafeInteger(sourceMediaId) || sourceMediaId <= 0) invalid('Invalid sourceMediaId');
    if (seenMediaId.has(sourceMediaId)) invalid(`Duplicate sourceMediaId: ${sourceMediaId}`);
    seenMediaId.add(sourceMediaId);

    const assetId = String(item.assetId ?? item.asset_id ?? '');
    if (!UUID.test(assetId)) invalid('Invalid assetId');

    const assetVersion = Number(item.assetVersion ?? item.asset_version ?? 1);
    if (!Number.isSafeInteger(assetVersion) || assetVersion <= 0) invalid('Invalid assetVersion');

    const assetKey = `${assetId}:${assetVersion}`;
    if (seenAsset.has(assetKey)) invalid(`Duplicate asset: ${assetKey}`);
    seenAsset.add(assetKey);

    const sourceObjectKey = String(item.sourceObjectKey ?? item.source_object_key ?? '');
    const srcLen = Buffer.byteLength(sourceObjectKey);
    if (srcLen < 1 || srcLen > 1024 || /[\u0000-\u001f\u007f]/.test(sourceObjectKey)) invalid('Invalid sourceObjectKey');

    const objectKey320 = String(item.objectKey320 ?? item.object_key_320 ?? '');
    if (!validKey(objectKey320)) invalid('Invalid objectKey320');

    const objectKey640 = String(item.objectKey640 ?? item.object_key_640 ?? '');
    if (!validKey(objectKey640)) invalid('Invalid objectKey640');

    const sha256320 = String(item.sha256320 ?? item.sha256_320 ?? '');
    if (!SHA256.test(sha256320)) invalid('Invalid sha256320');

    const sha256640 = String(item.sha256640 ?? item.sha256_640 ?? '');
    if (!SHA256.test(sha256640)) invalid('Invalid sha256640');

    const width320 = Number(item.width320 ?? item.width_320);
    const height320 = Number(item.height320 ?? item.height_320);
    if (!Number.isSafeInteger(width320) || width320 < 1 || width320 > 320) invalid('Invalid width320');
    if (!Number.isSafeInteger(height320) || height320 < 1 || height320 > 40000 || width320 * height320 > 40000000) invalid('Invalid height320');

    const width640 = Number(item.width640 ?? item.width_640);
    const height640 = Number(item.height640 ?? item.height_640);
    if (!Number.isSafeInteger(width640) || width640 < 1 || width640 > 640) invalid('Invalid width640');
    if (!Number.isSafeInteger(height640) || height640 < 1 || height640 > 40000 || width640 * height640 > 40000000) invalid('Invalid height640');

    const altText = String(item.altText ?? item.alt_text ?? '');
    if (Buffer.byteLength(altText) > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(altText)) invalid('Invalid altText');

    const rightsStatus = (item.rightsStatus ?? item.rights_status ?? 'pending') as LegacyAnimalMediaMapping['rightsStatus'];
    if (!['pending', 'authorized', 'self_created', 'rejected'].includes(rightsStatus)) invalid('Invalid rightsStatus');

    const pubStatus = (item.publicationStatus ?? item.publication_status ?? 'hidden') as LegacyAnimalMediaMapping['publicationStatus'];
    if (!['published', 'hidden', 'archived'].includes(pubStatus)) invalid('Invalid publicationStatus');

    if (pubStatus === 'published' && !['authorized', 'self_created'].includes(rightsStatus)) {
      invalid('Published animal media must have authorized or self_created rightsStatus');
    }

    const rightsEvidence = (item.rightsEvidence ?? item.rights_evidence ?? null) as string | null;
    if (['authorized', 'self_created'].includes(rightsStatus)) {
      if (typeof rightsEvidence !== 'string' || rightsEvidence.trim().length === 0 || Buffer.byteLength(rightsEvidence) > 4000) {
        invalid('Authorized rights require non-empty rightsEvidence');
      }
    } else if (rightsEvidence !== null && typeof rightsEvidence !== 'string') {
      invalid('Invalid rightsEvidence');
    }

    if (!animalPositions.has(publicId)) {
      animalPositions.set(publicId, new Set<number>());
    }
    animalPositions.get(publicId)!.add(position);

    mappings.push({
      publicId,
      position,
      sourceMediaId,
      assetId,
      assetVersion,
      sourceObjectKey,
      objectKey320,
      objectKey640,
      sha256320,
      sha256640,
      width320,
      height320,
      width640,
      height640,
      altText,
      rightsStatus,
      rightsEvidence,
      publicationStatus: pubStatus,
    });
  }

  // Verify position contiguity per animal
  for (const [aid, positions] of animalPositions) {
    const sorted = Array.from(positions).sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] !== i) {
        invalid(`Non-contiguous positions for animal ${aid}: expected ${i}, found ${sorted[i]}`);
      }
    }
  }

  return { version: 1, mappings };
}

export class PostgresLegacyAnimalMediaImporter {
  constructor(private readonly pool: AnimalMediaSqlPool) {}

  async import(
    input: unknown,
    options?: { dryRun?: boolean }
  ): Promise<{ inserted: number; replayed: number; published: number; total: number }> {
    const batch = parseLegacyAnimalMediaBatch(input);
    const client = await this.pool.connect();

    let inserted = 0;
    let replayed = 0;
    let published = 0;

    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['cms_legacy_public_animal_media']);

      for (const m of batch.mappings) {
        // 1. Verify animal exists in weact_cms.cms_legacy_public_animals
        const animalRes = await client.query<{ public_id: string; publication_status: string }>(
          `SELECT public_id::text, publication_status
           FROM weact_cms.cms_legacy_public_animals
           WHERE public_id = $1::uuid`,
          [m.publicId]
        );

        if (animalRes.rows.length !== 1) {
          invalid(`Animal record not found for public_id: ${m.publicId}`);
        }

        if (animalRes.rows[0]!.publication_status !== 'published') {
          invalid(`Animal record is not published for public_id: ${m.publicId}`);
        }

        // 2. Idempotent insert into cms_legacy_public_animal_media
        const insertRes = await client.query<{ public_id: string }>(
          `INSERT INTO weact_cms.cms_legacy_public_animal_media (
             public_id, position, source_media_id, asset_id, asset_version,
             source_object_key, object_key_320, object_key_640,
             sha256_320, sha256_640, width_320, height_320, width_640, height_640,
             alt_text, rights_status, rights_evidence, publication_status
           ) VALUES (
             $1::uuid, $2, $3, $4::uuid, $5,
             $6, $7, $8,
             $9, $10, $11, $12, $13, $14,
             $15, $16, $17, $18
           )
           ON CONFLICT (public_id, position) DO NOTHING
           RETURNING public_id`,
          [
            m.publicId, m.position, m.sourceMediaId, m.assetId, m.assetVersion,
            m.sourceObjectKey, m.objectKey320, m.objectKey640,
            m.sha256320, m.sha256640, m.width320, m.height320, m.width640, m.height640,
            m.altText, m.rightsStatus, m.rightsEvidence, m.publicationStatus,
          ]
        );

        if (insertRes.rows.length === 1) {
          inserted++;
          if (m.publicationStatus === 'published') published++;
        } else {
          // 3. Replay verification
          const existingRes = await client.query<Record<string, unknown>>(
            `SELECT public_id::text AS public_id, position, source_media_id, asset_id::text AS asset_id, asset_version,
                    source_object_key, object_key_320, object_key_640,
                    sha256_320, sha256_640, width_320, height_320, width_640, height_640,
                    alt_text, rights_status, rights_evidence, publication_status
             FROM weact_cms.cms_legacy_public_animal_media
             WHERE public_id = $1::uuid AND position = $2 FOR UPDATE`,
            [m.publicId, m.position]
          );

          if (existingRes.rows.length !== 1) {
            invalid(`Failed to load existing animal media row for replay at ${m.publicId}:${m.position}`);
          }

          const ex = existingRes.rows[0]!;
          const promoteToPublished = ex.publication_status === 'hidden' && m.publicationStatus === 'published';

          if (
            ex.public_id !== m.publicId ||
            Number(ex.position) !== m.position ||
            Number(ex.source_media_id) !== m.sourceMediaId ||
            ex.asset_id !== m.assetId ||
            Number(ex.asset_version) !== m.assetVersion ||
            ex.source_object_key !== m.sourceObjectKey ||
            ex.object_key_320 !== m.objectKey320 ||
            ex.sha256_320 !== m.sha256320 ||
            Number(ex.width_320) !== m.width320 ||
            Number(ex.height_320) !== m.height320 ||
            ex.object_key_640 !== m.objectKey640 ||
            ex.sha256_640 !== m.sha256640 ||
            Number(ex.width_640) !== m.width640 ||
            Number(ex.height_640) !== m.height640 ||
            ex.alt_text !== m.altText ||
            ex.rights_status !== m.rightsStatus ||
            ex.rights_evidence !== m.rightsEvidence ||
            (!promoteToPublished && ex.publication_status !== m.publicationStatus)
          ) {
            invalid(`Conflicting replay on existing animal media mapping at ${m.publicId}:${m.position}`);
          }

          if (promoteToPublished) {
            await client.query(
              `UPDATE weact_cms.cms_legacy_public_animal_media
               SET publication_status = $1
               WHERE public_id = $2::uuid AND position = $3`,
              ['published', m.publicId, m.position]
            );
            published++;
          }

          replayed++;
        }
      }

      if (options?.dryRun) {
        await client.query('ROLLBACK');
      } else {
        await client.query('COMMIT');
      }
      return { inserted, replayed, published, total: batch.mappings.length };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
}
