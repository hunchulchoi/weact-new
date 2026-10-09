import type { CmsFilters, ContentPage, EditorDocument, EditorSaveInput } from '@/contracts/cms';

/** In-memory synthetic fixture operations. Never call a remote service from this module. */
export function filterDocuments(docs: EditorDocument[], resource: string, filters: CmsFilters, page: number): ContentPage {
  const items = docs.filter(d => d.operations.view && d.resource === resource && d.title.includes(filters.q.trim()) && (filters.status === 'all' || d.status === filters.status));
  items.sort((a, b) => {
    if (filters.sort.startsWith('title_')) return a.title.localeCompare(b.title, 'ko') * (filters.sort === 'title_asc' ? 1 : -1);
    const key = filters.sort === 'published_desc' ? 'publishedAt' : 'modifiedAt';
    return ((a[key] ?? '').localeCompare(b[key] ?? '') || a.id.localeCompare(b.id)) * (filters.sort === 'modified_asc' ? 1 : -1);
  });
  const perPage = 10;
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), Math.max(1, Math.ceil(items.length / perPage)));
  return { items: items.slice((safePage - 1) * perPage, safePage * perPage).map(({ html: _html, compatibility: _compatibility, ...summary }) => summary), total: items.length, page: safePage, perPage, hasMore: safePage * perPage < items.length };
}
export function savePrototype(doc: EditorDocument, input: EditorSaveInput): EditorDocument {
  if (!doc.id.startsWith('prototype:') || !doc.operations.view || !doc.operations.edit || !doc.compatibility.editable
    || doc.id !== input.id || doc.resource !== input.resource || doc.version !== input.version
    || doc.category !== input.category || !input.title.trim() || input.title.length > 240
    || (doc.status === 'publish' && input.intent === 'draft')) throw new Error('예시 저장 상태를 확인해 주세요.');
  return { ...doc, title: input.title.trim(), html: input.html, version: `fixture:${crypto.randomUUID()}`, modifiedAt: new Date().toISOString(),
    status: input.intent === 'publish' ? 'publish' : input.intent === 'draft' ? 'draft' : doc.status };
}
