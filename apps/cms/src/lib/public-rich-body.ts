import type {PublicRichAlignment, PublicRichBlock, PublicRichBodyValue, PublicRichCell, PublicRichInline, PublicRichListItem, PublicRichMark, PublicRichParagraph, PublicRichTable} from '@/contracts/public-rich-body';

const encoder = new TextEncoder();
const RAW_BYTES = 2 * 1024 * 1024;
const TEXT_BYTES = 1024 * 1024;
const BASIC_MARKS = ['bold', 'italic', 'underline', 'strike'];
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function invalid(): never { throw new Error('Public rich body unavailable'); }
function text(value: unknown, maxBytes = TEXT_BYTES): string {
  if (typeof value !== 'string' || !value.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) || encoder.encode(value).byteLength > maxBytes) invalid();
  return value;
}
function object(value: unknown, required: string[], optional: string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) invalid();
  const keys = Object.keys(value);
  if (required.some(key => !Object.hasOwn(value, key)) || keys.some(key => !required.includes(key) && !optional.includes(key))) invalid();
  return value as Record<string, unknown>;
}
function children(value: unknown, nonempty = false): unknown[] {
  if (value === undefined && !nonempty) return [];
  if (!Array.isArray(value) || (nonempty && !value.length)) invalid();
  return value;
}
function integer(value: unknown, maximum = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1 || Number(value) > maximum) invalid();
  return value as number;
}
function alignment(value: unknown): PublicRichAlignment {
  if (value === undefined || value === null) return null;
  if (!['left', 'center', 'right', 'justify'].includes(value as string)) invalid();
  return value as PublicRichAlignment;
}
/** Copy only data descriptors before schema reads: no accessor execution, cycles or non-JSON values. */
function jsonCopy(value: unknown): unknown {
  const ancestors = new Set<object>(); let values = 0, rawSize = 0;
  const size = (bytes: number) => { rawSize += bytes; if (rawSize > RAW_BYTES) invalid(); };
  const visit = (input: unknown, depth: number): unknown => {
    if (++values > 100000 || depth > 100) invalid();
    if (input === null || typeof input === 'boolean') { size(JSON.stringify(input).length); return input; }
    if (typeof input === 'string') { text(input, RAW_BYTES); size(encoder.encode(JSON.stringify(input)).byteLength); return input; }
    if (typeof input === 'number') { if (!Number.isFinite(input)) invalid(); size(JSON.stringify(input).length); return input; }
    if (!input || typeof input !== 'object' || ancestors.has(input)) invalid();
    const array = Array.isArray(input);
    // ProseMirror computes attrs using Object.create(null); copying makes them ordinary JSON objects.
    if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(input))) invalid();
    ancestors.add(input);
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const own = Reflect.ownKeys(descriptors);
    if (own.some(key => typeof key !== 'string' || (key !== 'length' && (!descriptors[key]!.enumerable || !Object.hasOwn(descriptors[key]!, 'value'))))) invalid();
    let output: unknown;
    if (array) {
      const length = (input as unknown[]).length;
      if (length > 100000 || own.length !== length + 1) invalid();
      size(2 + Math.max(0, length - 1));
      output = Array.from({length}, (_, index) => { const descriptor = descriptors[String(index)]; if (!descriptor || !Object.hasOwn(descriptor, 'value')) invalid(); return visit(descriptor.value, depth + 1); });
    } else {
      const row: Record<string, unknown> = {};
      size(2 + Math.max(0, own.length - 1));
      for (const key of own) { if (key === '__proto__') invalid(); size(encoder.encode(JSON.stringify(key)).byteLength + 1); row[key as string] = visit(descriptors[key as string]!.value, depth + 1); }
      output = row;
    }
    ancestors.delete(input); return output;
  };
  const copy = visit(value, 0);
  if (encoder.encode(JSON.stringify(copy)).byteLength > RAW_BYTES) invalid();
  return copy;
}
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
}

/** Strict display projection of canonical editor JSON, never a publication or URL grant. */
export function publicRichBodyValue(input: unknown): PublicRichBodyValue {
  const root = object(jsonCopy(input), ['type'], ['content']);
  if (root.type !== 'doc') invalid();
  let nodes = 0, bytes = 0, omittedMedia = 0, omittedLinks = 0;
  const node = (value: unknown, depth: number, required: string[] = [], optional: string[] = []): Record<string, unknown> => {
    if (++nodes > 10000 || depth > 32) invalid();
    return object(value, ['type', ...required], optional);
  };
  const photoAttrs = (value: unknown) => {
    const a = object(value, ['attachment', 'uuid', 'version', 'sha', 'src', 'alt', 'caption']);
    integer(a.attachment); integer(a.version);
    if (typeof a.uuid !== 'string' || !UUID.test(a.uuid) || typeof a.sha !== 'string' || !/^[a-f0-9]{64}$/.test(a.sha)) invalid();
    text(a.src, 4096); text(a.alt, 8000); text(a.caption, 16000);
  };
  const inline = (value: unknown, depth: number, table = false): PublicRichInline => {
    const row = node(value, depth, [], ['text', 'marks']);
    if (row.type === 'hardBreak') { if (Object.keys(row).length !== 1) invalid(); return {type: 'hardBreak'}; }
    if (row.type !== 'text' || !Object.hasOwn(row, 'text')) invalid();
    const content = text(row.text); if (!content) invalid();
    bytes += encoder.encode(content).byteLength; if (bytes > TEXT_BYTES) invalid();
    const marks: PublicRichMark[] = [], seen = new Set<string>();
    for (const raw of children(row.marks)) {
      const mark = object(raw, ['type'], ['attrs']);
      if (typeof mark.type !== 'string' || seen.has(mark.type)) invalid(); seen.add(mark.type);
      if (mark.type === 'link') {
        if (table) invalid();
        const attrs = object(mark.attrs, ['href'], ['target', 'rel', 'class', 'title']); text(attrs.href, 4096);
        for (const key of ['target', 'rel', 'class', 'title']) if (attrs[key] !== undefined && attrs[key] !== null) text(attrs[key], 4096);
        omittedLinks++; continue;
      }
      if (mark.type === 'textStyle') { if (table || (mark.attrs !== undefined && Object.keys(object(mark.attrs, [])).length)) invalid(); continue; }
      if (![...BASIC_MARKS, ...(table ? [] : ['code'])].includes(mark.type)) invalid();
      if (mark.attrs !== undefined) object(mark.attrs, []);
      marks.push({type: mark.type as PublicRichMark['type']});
    }
    if (seen.has('code') && seen.size !== 1) invalid();
    return {type: 'text', text: content, ...(marks.length ? {marks} : {})};
  };
  const paragraph = (value: unknown, depth: number, table = false): PublicRichParagraph => {
    const row = node(value, depth, [], ['attrs', 'content']);
    if (row.type !== 'paragraph') invalid();
    const attrs = row.attrs === undefined ? {} : object(row.attrs, [], ['textAlign']);
    const textAlign = alignment(attrs.textAlign); if (table && textAlign !== null) invalid();
    return {type: 'paragraph', attrs: {textAlign}, content: children(row.content).map(child => inline(child, depth + 1, table))};
  };
  const table = (row: Record<string, unknown>, depth: number): PublicRichTable => {
    const attrs = object(row.attrs, ['weactNextCms']); if (attrs.weactNextCms !== 1) invalid();
    const rawRows = children(row.content, true); if (rawRows.length > 50) invalid();
    const occupied: boolean[][] = Array.from({length: rawRows.length}, () => []); let width = 0, count = 0;
    const content = rawRows.map((raw, y) => {
      const r = node(raw, depth + 1, [], ['content']); if (r.type !== 'tableRow') invalid();
      let x = 0;
      const cells: PublicRichCell[] = children(r.content).map(rawCell => {
        const c = node(rawCell, depth + 2, ['attrs', 'content']); if (c.type !== 'tableCell' && c.type !== 'tableHeader') invalid();
        const a = object(c.attrs, ['colspan', 'rowspan'], ['colwidth']);
        const colspan = integer(a.colspan, 20), rowspan = integer(a.rowspan, 20);
        if ((a.colwidth !== undefined && a.colwidth !== null) || ++count > 1000 || y + rowspan > rawRows.length) invalid();
        while (occupied[y]![x]) x++;
        if (x + colspan > 20) invalid();
        for (let dy = 0; dy < rowspan; dy++) for (let dx = 0; dx < colspan; dx++) { if (occupied[y + dy]![x + dx]) invalid(); occupied[y + dy]![x + dx] = true; }
        width = Math.max(width, x + colspan); x += colspan;
        return {type: c.type, attrs: {colspan, rowspan, colwidth: null}, content: children(c.content, true).map(child => paragraph(child, depth + 3, true))};
      });
      return {type: 'tableRow' as const, content: cells};
    });
    if (!width || occupied.some(r => Array.from({length: width}, (_, x) => r[x]).some(value => value !== true))) invalid();
    return {type: 'table', attrs: {weactNextCms: 1}, content};
  };
  const block = (value: unknown, depth: number, top: boolean): PublicRichBlock | null => {
    const row = node(value, depth, [], ['attrs', 'content']);
    if (row.type === 'paragraph') { nodes--; return paragraph(value, depth); }
    if (row.type === 'heading') {
      const attrs = object(row.attrs, ['level'], ['textAlign']); if (attrs.level !== 2 && attrs.level !== 3) invalid();
      return {type: 'heading', attrs: {level: attrs.level, textAlign: alignment(attrs.textAlign)}, content: children(row.content).map(child => inline(child, depth + 1))};
    }
    if (row.type === 'horizontalRule') { if (Object.keys(row).length !== 1) invalid(); return {type: 'horizontalRule'}; }
    if (row.type === 'table') { if (!top || !Object.hasOwn(row, 'attrs')) invalid(); return table(row, depth); }
    if (row.type === 'blockquote') {
      if (row.attrs !== undefined) invalid();
      return {type: 'blockquote', content: children(row.content, true).map(child => { const result = block(child, depth + 1, false); if (!result) invalid(); return result; })};
    }
    if (row.type === 'bulletList' || row.type === 'orderedList') {
      if (row.type === 'bulletList' && row.attrs !== undefined) invalid();
      const content: PublicRichListItem[] = children(row.content, true).map(raw => {
        const item = node(raw, depth + 1, ['content']); if (item.type !== 'listItem') invalid();
        const parts = children(item.content, true); if (object(parts[0], ['type'], ['attrs', 'content']).type !== 'paragraph') invalid();
        return {type: 'listItem', content: parts.map(child => { const result = block(child, depth + 2, false); if (!result) invalid(); return result; })};
      });
      if (row.type === 'bulletList') return {type: 'bulletList', content};
      const attrs = row.attrs === undefined ? {} : object(row.attrs, [], ['start', 'type']);
      const start = integer(attrs.start ?? 1);
      if (attrs.type !== undefined && attrs.type !== null && !['1', 'a', 'A', 'i', 'I'].includes(attrs.type as string)) invalid();
      return {type: 'orderedList', attrs: {start, type: (attrs.type ?? null) as '1' | 'a' | 'A' | 'i' | 'I' | null}, content};
    }
    if (!top) invalid();
    if (row.type === 'cmsPhoto') { if (row.content !== undefined) invalid(); photoAttrs(row.attrs); omittedMedia++; return null; }
    if (row.type === 'image') {
      if (row.content !== undefined) invalid(); const attrs = object(row.attrs, ['src'], ['alt', 'title', 'width', 'height']); text(attrs.src, 4096);
      for (const key of ['alt', 'title']) if (attrs[key] !== null && attrs[key] !== undefined) text(attrs[key], 8000);
      for (const key of ['width', 'height']) if (attrs[key] !== null && attrs[key] !== undefined) integer(attrs[key]);
      omittedMedia++; return null;
    }
    if (row.type === 'cmsGallery') {
      if (row.attrs !== undefined) invalid(); const photos = children(row.content, true); if (photos.length < 2 || photos.length > 20) invalid();
      for (const raw of photos) { const photo = node(raw, depth + 1, ['attrs']); if (photo.type !== 'cmsPhoto') invalid(); photoAttrs(photo.attrs); omittedMedia++; }
      return null;
    }
    if (row.type === 'cmsLinkCard') {
      if (row.content !== undefined) invalid(); const a = object(row.attrs, ['url', 'title'], ['description', 'fetchedAt', 'thumbnail']); text(a.url, 4096); text(a.title, 1200);
      if (a.description !== undefined && a.description !== null) text(a.description, 65536);
      if (a.fetchedAt !== undefined && a.fetchedAt !== null) text(a.fetchedAt, 64);
      if (a.thumbnail !== undefined && a.thumbnail !== null) { photoAttrs(a.thumbnail); omittedMedia++; }
      omittedLinks++; return null;
    }
    return invalid();
  };
  const content: PublicRichBlock[] = [];
  for (const raw of children(root.content)) { const result = block(raw, 1, true); if (result) content.push(result); }
  return freeze({document: {type: 'doc', content}, omittedMedia, omittedLinks});
}
