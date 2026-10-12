import 'server-only';
import {isLegacyEditorImageUrl} from '../lib/legacy-editor-image';
import { createHash } from 'node:crypto';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import sanitizeHtml from 'sanitize-html';
import type { ContentCompatibility } from '@/contracts/cms';
import { normalizeCmsMediaUrl } from '@/lib/media-url';
import { editorMediaUrl } from '@/lib/cms-editor-media-url';
import { normalizeEditorMediaUrl } from '@/lib/cms-editor-media-url';
import { convertNativePhotos, isEditorPhoto, isEditorGallery } from './cms-photo-body';
import { convertNativeTables, isEditorTable } from './cms-table-body';
import {convertNativeLinkCards,isEditorLinkCard} from './cms-link-card-body';

type Node = DefaultTreeAdapterMap['node'];
const editableTags = new Set(['p', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'br', 'ul', 'ol', 'li', 'blockquote', 'hr']);
const safeTags = [...editableTags, 'table', 'tbody', 'tr', 'td', 'th', 'thead', 'tfoot', 'h1', 'h4', 'h5', 'h6', 'figure', 'figcaption', 'caption', 'img', 'div', 'span', 'pre', 'code', 'aside'];
function supportedComment(data: string): boolean {
  const match = data.match(/^\s*(\/?)wp:([a-z0-9/-]+)(?:\s+([\s\S]*?))?\s*$/i);
  if (!match || !['paragraph', 'heading', 'list', 'list-item', 'quote'].includes(match[2]!)) return false;
  const rawAttrs = match[3]?.trim();
  if (!rawAttrs) return true;
  if (match[1]) return false;
  try {
    const attrs: unknown = JSON.parse(rawAttrs);
    return attrs !== null && typeof attrs === 'object' && !Array.isArray(attrs) && Object.keys(attrs).length === 0;
  } catch { return false; }
}
function safeLinkUrl(raw: string): boolean {
  if (/[\\\u0000-\u0020\u007f]/.test(raw)) return false;
  try {
    const url = new URL(raw, 'https://weact-new.devfor.link');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
    return true;
  } catch { return false; }
}

/** Never return an editable document when Tiptap could silently discard source structure. */
export function prepareForEditor(raw: string, context?: { resource: string; id: string }): { html: string; compatibility: ContentCompatibility; sourceSha256: string } {
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > 2 * 1024 * 1024) throw new Error('본문 형식을 확인해 주세요.');
  const candidate = convertNativeLinkCards(convertNativeTables(convertNativePhotos(raw, context)),context);
  let protectedSource = false;
  let linkCards=0;
  let repairedElement=false;
  const walk = (node: Node): void => {
    if('tagName' in node&&node.tagName==='img'&&node.attrs.length===2&&node.attrs.every(a=>['src','alt'].includes(a.name))&&isLegacyEditorImageUrl(node.attrs.find(a=>a.name==='src')?.value??'',context))return;
    if(isEditorLinkCard(node,candidate,context)) { if(++linkCards>100)protectedSource=true; return; }
    if (isEditorPhoto(node, context) || isEditorGallery(node, context) || isEditorTable(node,candidate)) return;
    if (node.nodeName === '#comment' && 'data' in node && !supportedComment(node.data)) protectedSource = true;
    if ('tagName' in node) {
      if(!['br','hr','img'].includes(node.tagName) && (!node.sourceCodeLocation?.startTag || !node.sourceCodeLocation.endTag))repairedElement=true;
      if (!editableTags.has(node.tagName)) protectedSource = true;
      for (const attr of node.attrs) {
        const basic = ['colspan', 'rowspan'].includes(attr.name) && ['td', 'th'].includes(node.tagName);
        const link = node.tagName === 'a' && attr.name === 'href' && safeLinkUrl(attr.value);
        // Arbitrary classes/styles/metadata need explicit editor support before a write round trip.
        if (!basic && !link) protectedSource = true;
      }
    }
    if ('childNodes' in node) node.childNodes.forEach(walk);
  };
  walk(parseFragment(candidate, { sourceCodeLocationInfo: true, onParseError: () => { protectedSource = true; } }));
  if(linkCards>0 && repairedElement)protectedSource=true;
  if (/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(raw)) protectedSource = true;
  const html = sanitizeHtml(candidate, {
    allowedTags: safeTags,
    allowedAttributes: { a: ['href'], img: ['src', 'alt', 'width', 'height', 'class'], figure: ['class', 'data-weact-photo', 'data-attachment', 'data-uuid', 'data-version', 'data-sha'], div: ['data-weact-gallery'], table: ['data-weact-table'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'], aside:['data-weact-link-card','data-fetched-at'] },
    allowedClasses: { img: [/^wp-image-\d+$/], figure: ['wp-block-gallery', 'wp-block-image'] },
    allowedSchemes: ['http', 'https'], allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attrs): sanitizeHtml.Tag => {
        const href=attrs.href;
        const mediaLink=context && href && /^(?:https:\/\/weact-new\.devfor\.link)?\/wp-json\/weact\/v1\/cms-media\//.test(href);
        const safe=mediaLink ? editorMediaUrl(href!,context!) : href && safeLinkUrl(href) ? href : null;
        return {tagName,attribs:safe ? {href:safe} : {}};
      },
      img: (tagName, attrs) => {
        const prepared = attrs.src ? normalizeEditorMediaUrl(attrs.src) : null;
        const preparedParams = prepared ? new URLSearchParams(prepared.slice('/api/cms/media?'.length)) : null;
        const boundPrepared = context && preparedParams?.get('resource') === context.resource && preparedParams.get('id') === context.id ? prepared : null;
        const src = attrs.src && isLegacyEditorImageUrl(attrs.src,context) ? attrs.src : attrs.src ? (context ? (boundPrepared ?? editorMediaUrl(attrs.src, context)) : normalizeCmsMediaUrl(attrs.src)) : null;
        const { src: _source, ...identity } = attrs;
        return { tagName, attribs: src ? { ...identity, src } : identity };
      },
    },
  });
  return {
    html,
    sourceSha256: createHash('sha256').update(raw, 'utf8').digest('hex'),
    compatibility: { editable: !protectedSource, warnings: protectedSource ? ['원문의 사진·표·부가 정보를 보존하기 위해 읽기 전용으로 열었습니다.'] : [] },
  };
}
