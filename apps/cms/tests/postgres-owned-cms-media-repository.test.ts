import { describe, expect, it, vi } from 'vitest';
import { PostgresOwnedCmsMediaRepository, type OwnedCmsMediaSqlClient, type OwnedCmsMediaSqlPool } from '@/infrastructure/postgres-owned-cms-media-repository';
import type { OwnedCmsMediaManifest } from '@/contracts/owned-cms-media';

const actor = 'actor:one', draft = '11111111-1111-4111-8111-111111111111', mutation = '22222222-2222-4222-8222-222222222222', asset = '33333333-3333-4333-8333-333333333333';
const manifest: OwnedCmsMediaManifest = {
  assetId: asset, draftId: draft, ownerActorId: actor, assetVersion: 1, createdAt: '2026-10-11T00:00:00Z',
  original: { objectKey: `cms/originals/${asset}/v1/source.webp`, sha256: 'a'.repeat(64), mimeType: 'image/webp', byteSize: 20 },
  variants: Object.fromEntries((['card_320', 'card_640', 'detail_960', 'detail_1600'] as const).map((variant) => [variant, { objectKey: `cms/derivatives/${asset}/v1/webp-v1/${variant}.webp`, sha256: 'b'.repeat(64), mimeType: 'image/webp', byteSize: 20, width: 16, height: 12 }])) as OwnedCmsMediaManifest['variants'],
};
function harness(options: { failCommit?: boolean } = {}) {
  const calls: { sql: string; values: readonly unknown[] }[] = [];
  const client: OwnedCmsMediaSqlClient = {
    query: vi.fn(async (sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.startsWith('SELECT id::text,resource')) return { rows: [{ id: draft, resource: 'stories.rescue', author_id: actor, status: 'draft' }], rowCount: 1 };
      if (sql.includes('INSERT INTO')) return { rows: [{ asset_id: asset }], rowCount: 1 };
      if (sql.includes('cms_owned_media_mutation_receipts')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM weact_cms.cms_owned_media_assets')) return { rows: [{ asset_id: asset, draft_id: draft, owner_actor_id: actor, asset_version: 1, original_key: manifest.original.objectKey, original_sha256: manifest.original.sha256, original_mime_type: manifest.original.mimeType, original_byte_size: 20, processing_status: 'ready', rights_status: 'pending', created_at: manifest.createdAt }], rowCount: 1 };
      if (sql.includes('FROM weact_cms.cms_owned_media_variants')) return { rows: Object.entries(manifest.variants).map(([variant, v]) => ({ variant, object_key: v.objectKey, sha256: v.sha256, mime_type: v.mimeType, byte_size: v.byteSize, width_px: v.width, height_px: v.height })), rowCount: 4 };
      if (sql === 'COMMIT' && options.failCommit) throw new Error('connection lost during commit');
      return { rows: [], rowCount: 0 };
    }) as unknown as OwnedCmsMediaSqlClient['query'],
    release: vi.fn(),
  };
  const pool: OwnedCmsMediaSqlPool = { connect: vi.fn(async () => client) };
  return { calls, client, pool, repository: new PostgresOwnedCmsMediaRepository(pool) };
}
describe('Postgres owned media manifest repository', () => {
  it('lists only pending media for the exact draft and owner, preserving stored keys', async () => {
    const f = harness();
    const items = await f.repository.transaction(actor, mutation, async tx => {
      expect(await tx.lockDraft(draft)).toMatchObject({ id: draft, authorId: actor });
      return tx.listManifests(draft, actor, 51);
    });
    expect(items).toEqual([manifest]);
    const query = f.calls.find(call => call.sql.includes('ORDER BY created_at DESC,asset_id LIMIT'))!;
    expect(query.values).toEqual([draft, actor, 51]);
    expect(query.sql).toContain("rights_status='pending'");
    expect(query.sql).toContain("owner_actor_id=$2");
  });
  it('locks mutation, parameterizes owner-scoped draft, inserts manifest and reads exact keys back', async () => {
    const f = harness();
    const result = await f.repository.transaction(actor, mutation, async (tx) => {
      expect(await tx.lockDraft(draft)).toMatchObject({ id: draft, authorId: actor, status: 'draft' });
      expect(await tx.readReceipt(actor, mutation)).toBeNull();
      expect(await tx.insert(manifest, { actorId: actor, draftId: draft, mutationId: mutation, requestHash: `sha256:${'c'.repeat(64)}`, assetId: asset })).toBe(true);
      return tx.readManifest(asset);
    });
    expect(result).toEqual(manifest);
    expect(f.calls[0]?.sql).toBe('BEGIN ISOLATION LEVEL READ COMMITTED');
    expect(f.calls[1]?.sql).toContain('pg_advisory_xact_lock');expect(f.calls[1]?.values).toEqual([JSON.stringify([actor,mutation])]);expect(String(f.calls[1]?.values[0])).not.toContain('\0');
    const draftCall = f.calls.find((call) => call.sql.startsWith('SELECT id::text,resource'))!;
    expect(draftCall.values).toEqual([draft]);
    expect(draftCall.sql).toContain("source='next' AND status='draft' AND deleted_at IS NULL FOR UPDATE");
    expect(f.calls.filter((call) => call.sql.startsWith('INSERT INTO weact_cms.cms_owned_media_variants'))).toHaveLength(4);
    expect(f.calls.at(-1)?.sql).toBe('COMMIT');
    expect(f.client.release).toHaveBeenCalledOnce();
  });
  it('rolls back callback failures and never replays them', async () => {
    const f = harness(), callback = vi.fn(async () => { throw new Error('abort'); });
    await expect(f.repository.transaction(actor, mutation, callback)).rejects.toThrow('abort');
    expect(callback).toHaveBeenCalledOnce();
    expect(f.calls.at(-1)?.sql).toBe('ROLLBACK');
  });
  it('does not claim rollback after an ambiguous commit failure', async () => {
    const f = harness({ failCommit: true });
    await expect(f.repository.transaction(actor, mutation, async () => 'done')).rejects.toThrow('storage operation failed');
    expect(f.calls.map((call) => call.sql)).not.toContain('ROLLBACK');
  });
});
