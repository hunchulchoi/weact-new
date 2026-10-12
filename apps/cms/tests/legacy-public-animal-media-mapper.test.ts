import { describe, expect, it, vi } from 'vitest';
import {
  PostgresLegacyAnimalMediaImporter,
  parseLegacyAnimalMediaBatch,
  LegacyAnimalMediaBatch,
} from '../src/infrastructure/postgres-legacy-animal-media';

const animalId = '75ba581e-df89-548d-a55e-00a71b1fc487';
const assetId = 'e0e40c9e-0cf3-4dfe-a406-42e2337350fe';
const rightsEvidence =
  'Legacy WordPress WP-Post thumbnail / attached media rights verified under rescue board record 75ba581e-df89-548d-a55e-00a71b1fc487 / post 13028. Rights status: authorized; usage: public rescue profile gallery.';

const validRecord = {
  publicId: animalId,
  position: 0,
  sourceMediaId: 101,
  assetId,
  assetVersion: 1,
  sourceObjectKey: 'legacy/animals/dog1.jpg',
  objectKey320: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_320.webp',
  objectKey640: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_640.webp',
  sha256320: 'a'.repeat(64),
  sha256640: 'b'.repeat(64),
  width320: 320,
  height320: 240,
  width640: 640,
  height640: 480,
  altText: '구조견 프로필 사진',
  rightsStatus: 'authorized' as const,
  rightsEvidence,
  publicationStatus: 'published' as const,
};

function validBatch(): LegacyAnimalMediaBatch {
  return {
    version: 1,
    mappings: [{ ...validRecord }],
  };
}

function fixture(existingAnimal = { public_id: animalId, publication_status: 'published' }, existingMedia: Record<string, unknown>[] = []) {
  const calls: { sql: string; values?: readonly unknown[] }[] = [];
  const query = vi.fn(async (sql: string, values?: readonly unknown[]) => {
    calls.push({ sql, values });
    if (sql.includes('FROM weact_cms.cms_legacy_public_animals')) {
      return existingAnimal ? { rows: [existingAnimal], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (sql.includes('INSERT INTO weact_cms.cms_legacy_public_animal_media')) {
      return existingMedia.length ? { rows: [], rowCount: 0 } : { rows: [{ public_id: animalId }], rowCount: 1 };
    }
    if (sql.includes('UPDATE weact_cms.cms_legacy_public_animal_media')) {
      return { rows: [{ public_id: animalId }], rowCount: 1 };
    }
    if (sql.includes('FROM weact_cms.cms_legacy_public_animal_media')) {
      return { rows: existingMedia, rowCount: existingMedia.length };
    }
    return { rows: [], rowCount: 0 };
  });
  const client = { query, release: vi.fn() };
  const pool = { connect: vi.fn(async () => client) };
  return { mapper: new PostgresLegacyAnimalMediaImporter(pool as never), calls, query, client };
}

describe('parseLegacyAnimalMediaBatch', () => {
  it('parses valid animal media batch successfully', () => {
    const batch = validBatch();
    const result = parseLegacyAnimalMediaBatch(batch);
    expect(result.version).toBe(1);
    expect(result.mappings).toHaveLength(1);
    expect(result.mappings[0]?.publicId).toBe(animalId);
  });

  it('rejects non-contiguous positions for the same animal', () => {
    const batch = {
      version: 1,
      mappings: [
        { ...validRecord, position: 0 },
        { ...validRecord, position: 2, sourceMediaId: 102, assetId: 'e0e40c9e-0cf3-4dfe-a406-42e2337350ff' },
      ],
    };
    expect(() => parseLegacyAnimalMediaBatch(batch)).toThrow(/Non-contiguous positions/);
  });

  it('rejects published media when rightsStatus is pending', () => {
    const batch = {
      version: 1,
      mappings: [
        { ...validRecord, rightsStatus: 'pending' as const, publicationStatus: 'published' as const },
      ],
    };
    expect(() => parseLegacyAnimalMediaBatch(batch)).toThrow(/Published animal media must have authorized/);
  });

  it('rejects authorized media with empty rightsEvidence', () => {
    const batch = {
      version: 1,
      mappings: [
        { ...validRecord, rightsEvidence: '' },
      ],
    };
    expect(() => parseLegacyAnimalMediaBatch(batch)).toThrow(/Authorized rights require non-empty rightsEvidence/);
  });

  it('rejects invalid derivative object keys', () => {
    const batch = {
      version: 1,
      mappings: [
        { ...validRecord, objectKey320: 'invalid-prefix/image.webp' },
      ],
    };
    expect(() => parseLegacyAnimalMediaBatch(batch)).toThrow(/Invalid objectKey320/);
  });
});

describe('PostgresLegacyAnimalMediaImporter', () => {
  it('imports valid animal media row within transaction and lock', async () => {
    const f = fixture();
    const res = await f.mapper.import(validBatch());
    expect(res).toEqual({ inserted: 1, replayed: 0, published: 1, total: 1 });

    const sqlFirstWords = f.calls.map(({ sql }) => sql.trim().split(/\s+/)[0]);
    expect(sqlFirstWords).toEqual(['BEGIN', 'SELECT', 'SELECT', 'INSERT', 'COMMIT']);
    expect(f.calls[1]?.sql).toContain('pg_advisory_xact_lock');
    expect(f.calls[2]?.sql).toContain('FROM weact_cms.cms_legacy_public_animals');
    expect(f.calls[3]?.sql).toContain('INSERT INTO weact_cms.cms_legacy_public_animal_media');
    expect(f.client.release).toHaveBeenCalled();
  });

  it('rolls back when dryRun option is specified', async () => {
    const f = fixture();
    const res = await f.mapper.import(validBatch(), { dryRun: true });
    expect(res).toEqual({ inserted: 1, replayed: 0, published: 1, total: 1 });
    const sqlFirstWords = f.calls.map(({ sql }) => sql.trim().split(/\s+/)[0]);
    expect(sqlFirstWords).toEqual(['BEGIN', 'SELECT', 'SELECT', 'INSERT', 'ROLLBACK']);
  });

  it('rejects and rolls back if animal does not exist in cms_legacy_public_animals', async () => {
    const f = fixture(null as never);
    await expect(f.mapper.import(validBatch())).rejects.toThrow(/Animal record not found/);
    expect(f.calls.map(({ sql }) => sql.trim().split(/\s+/)[0])).toEqual(['BEGIN', 'SELECT', 'SELECT', 'ROLLBACK']);
  });

  it('rejects and rolls back if animal is not published', async () => {
    const f = fixture({ public_id: animalId, publication_status: 'draft' });
    await expect(f.mapper.import(validBatch())).rejects.toThrow(/Animal record is not published/);
    expect(f.calls.map(({ sql }) => sql.trim().split(/\s+/)[0])).toEqual(['BEGIN', 'SELECT', 'SELECT', 'ROLLBACK']);
  });

  it('replays existing identical media row idempotently', async () => {
    const existingRow = {
      public_id: animalId,
      position: 0,
      source_media_id: 101,
      asset_id: assetId,
      asset_version: 1,
      source_object_key: 'legacy/animals/dog1.jpg',
      object_key_320: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_320.webp',
      object_key_640: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_640.webp',
      sha256_320: 'a'.repeat(64),
      sha256_640: 'b'.repeat(64),
      width_320: 320,
      height_320: 240,
      width_640: 640,
      height_640: 480,
      alt_text: '구조견 프로필 사진',
      rights_status: 'authorized',
      rights_evidence: rightsEvidence,
      publication_status: 'published',
    };
    const f = fixture(undefined, [existingRow]);
    const res = await f.mapper.import(validBatch());
    expect(res).toEqual({ inserted: 0, replayed: 1, published: 0, total: 1 });
  });

  it('promotes existing hidden row to published on replay', async () => {
    const existingRow = {
      public_id: animalId,
      position: 0,
      source_media_id: 101,
      asset_id: assetId,
      asset_version: 1,
      source_object_key: 'legacy/animals/dog1.jpg',
      object_key_320: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_320.webp',
      object_key_640: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_640.webp',
      sha256_320: 'a'.repeat(64),
      sha256_640: 'b'.repeat(64),
      width_320: 320,
      height_320: 240,
      width_640: 640,
      height_640: 480,
      alt_text: '구조견 프로필 사진',
      rights_status: 'authorized',
      rights_evidence: rightsEvidence,
      publication_status: 'hidden',
    };
    const f = fixture(undefined, [existingRow]);
    const res = await f.mapper.import(validBatch());
    expect(res).toEqual({ inserted: 0, replayed: 1, published: 1, total: 1 });
    expect(f.calls.at(-2)?.sql).toContain("SET publication_status = $1");
  });

  it('rejects conflicting replay with mismatched hash', async () => {
    const existingRow = {
      public_id: animalId,
      position: 0,
      source_media_id: 101,
      asset_id: assetId,
      asset_version: 1,
      source_object_key: 'legacy/animals/dog1.jpg',
      object_key_320: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_320.webp',
      object_key_640: 'weact-new/derivatives/' + assetId + '/v1/webp-v1/card_640.webp',
      sha256_320: 'c'.repeat(64), // different hash
      sha256_640: 'b'.repeat(64),
      width_320: 320,
      height_320: 240,
      width_640: 640,
      height_640: 480,
      alt_text: '구조견 프로필 사진',
      rights_status: 'authorized',
      rights_evidence: rightsEvidence,
      publication_status: 'published',
    };
    const f = fixture(undefined, [existingRow]);
    await expect(f.mapper.import(validBatch())).rejects.toThrow(/Conflicting replay/);
  });
});
