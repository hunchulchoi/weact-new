// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { prototypeEnabled, prototypeDocuments } from '@/server/prototype';
import { filterDocuments, savePrototype } from '@/lib/prototype-store';

describe('isolated prototype', () => {
  it('is absent by default and needs an explicit flag', () => {
    expect(prototypeEnabled({})).toBe(false);
    expect(prototypeEnabled({ WEACT_CMS_PROTOTYPE_ENABLED: 'true' })).toBe(false);
    expect(prototypeEnabled({ WEACT_CMS_PROTOTYPE_ENABLED: '1' })).toBe(true);
  });
  it('uses synthetic identities and protects unsupported legacy bodies', () => {
    const docs = prototypeDocuments();
    expect(docs.every(d => d.id.startsWith('prototype:') && d.sourceId === null && d.publicId === null)).toBe(true);
    expect(docs.find(d => d.id === 'prototype:legacy')?.compatibility.editable).toBe(false);
    expect(docs.find(d => d.id === 'prototype:legacy')?.html).toContain('<caption>활동표</caption>');
  });
  it('filters Korean titles/resource/status and computes a server-style page', () => {
    const docs = prototypeDocuments();
    const result = filterDocuments(docs, 'stories.rescue', { q: '구조', status: 'draft', sort: 'modified_desc' }, 1);
    expect(result.total).toBe(1); expect(result.items[0]?.id).toBe('prototype:draft');
    expect(result.items[0]).not.toHaveProperty('html');
  });
  it('saves only a matching editable fixture/version and never unpublishes through draft', () => {
    const doc = prototypeDocuments()[0]!;
    const input = { id: doc.id, resource: doc.resource, version: doc.version, title: '바꾼 제목', html: '<p>바꾼 본문</p>', category: doc.category, intent: 'save' as const };
    const saved = savePrototype(doc, input);
    expect(saved.version).not.toBe(doc.version); expect(saved.title).toBe('바꾼 제목');
    expect(() => savePrototype(saved, input)).toThrow();
    expect(() => savePrototype({ ...doc, compatibility: { editable: false, warnings: [] } }, input)).toThrow();
    expect(() => savePrototype({ ...doc, id: 'wp:1' }, { ...input, id: 'wp:1' })).toThrow();
    expect(() => savePrototype({ ...doc, status: 'publish' }, { ...input, intent: 'draft' })).toThrow();
  });
});
