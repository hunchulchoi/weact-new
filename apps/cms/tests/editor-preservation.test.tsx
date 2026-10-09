import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlogEditor, sanitizeLegacy } from '@/components/blog-editor';
import type { EditorDocument, EditorSaveInput } from '@/contracts/cms';

// jsdom lacks layout; ProseMirror needs these to measure positions.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  window.Range.prototype.getBoundingClientRect = () => rect;
  window.Range.prototype.getClientRects = () => ({ item: () => null, length: 0, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  window.Element.prototype.getClientRects = function () { return { item: () => null, length: 0, [Symbol.iterator]: [][Symbol.iterator] } as unknown as DOMRectList; };
  document.elementFromPoint = () => null;
});

const ops = { view: true, create: true, edit: true, delete: false };

const base: EditorDocument = {
  id: 'doc-9', source: 'wordpress', sourceId: 42, publicId: null, resource: 'stories.rescue',
  title: '원문 보존 대상', status: 'publish', category: 'rescue', author: '테스트', createdAt: null,
  modifiedAt: null, publishedAt: '2026-10-01', publicUrl: null, version: '12',
  operations: ops, html: '<p>일반 본문</p>', compatibility: { editable: true, warnings: [] },
};

// Gutenberg HTML the editor schema does not model — server must mark these not editable.
const LEGACY_HTML = [
  '<figure class="wp-block-gallery columns-3"><figure class="wp-block-image"><img src="https://img.test/a.webp" class="wp-image-11"/><figcaption>갤러리 캡션</figcaption></figure><figure class="wp-block-image"><img src="https://img.test/b.webp" class="wp-image-22"/></figure></figure>',
  '<figure class="wp-block-table"><table><thead><tr><th>머리</th></tr></thead><tbody><tr><td colspan="2">셀</td></tr></tbody></table><figcaption>표 설명</figcaption></figure>',
  '<figure class="wp-block-pullquote"><blockquote><p>인용구</p></blockquote></figure>',
  '<div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="https://weactkorea.org/donate">후원</a></div></div>',
  '<figure class="wp-block-image"><img src="https://img.test/c.webp" class="wp-image-33"/><figcaption>사진 캡션</figcaption></figure>',
].join('');

const readOnlyDoc = (html: string, warnings: string[] = []): EditorDocument => ({
  ...base, html, compatibility: { editable: false, warnings },
});

describe('BlogEditor preservation', () => {
  it('keeps gallery structure, captions and wp-image classes verbatim in read-only mode', () => {
    render(<BlogEditor initialDocument={readOnlyDoc(LEGACY_HTML, ['갤러리·표·버튼 블록 포함'])} />);
    const body = document.querySelector('.be-legacy')!;
    expect(body.innerHTML).toContain('wp-block-gallery');
    expect(body.innerHTML).toContain('wp-image-11');
    expect(body.innerHTML).toContain('wp-image-33');
    expect(body.innerHTML).toContain('갤러리 캡션');
    expect(body.innerHTML).toContain('<thead>');
    expect(body.innerHTML).toContain('colspan="2"');
    expect(body.innerHTML).toContain('wp-block-button__link');
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByRole('button', { name: /저장|게시|사진|갤러리/ })).toBeNull();
  });

  it('cannot mutate read-only content: no editor instance, no save path', () => {
    const onSave = vi.fn();
    render(<BlogEditor initialDocument={readOnlyDoc(LEGACY_HTML)} onSave={onSave} />);
    expect(document.querySelector('.ProseMirror')).toBeNull();
    expect(document.querySelectorAll('input,select,textarea').length).toBe(0);
    expect(document.querySelectorAll('button').length).toBe(0);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('never renders the html string anywhere when view is false', () => {
    render(<BlogEditor initialDocument={{ ...base, html: LEGACY_HTML, operations: { ...ops, view: false } }} />);
    expect(document.body.innerHTML).not.toContain('본문 내용');
    expect(document.body.innerHTML).not.toContain('wp-block-gallery');
    expect(document.body.innerHTML).not.toContain('wp-image-11');
    expect(document.querySelector('.be-legacy')).toBeNull();
    expect(document.querySelector('.ProseMirror')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('볼 권한이 없습니다');
  });

  it('strips dangerous markup but preserves safe structure in read-only mode', () => {
    render(<BlogEditor initialDocument={readOnlyDoc(
      '<figure class="wp-block-image"><img src="https://img.test/x.webp" class="wp-image-5" onload="evil()"/><figcaption onclick="x()">캡션</figcaption></figure><script>steal()</script>',
    )} />);
    const body = document.querySelector('.be-legacy')!;
    expect(body.innerHTML).toContain('wp-image-5');
    expect(body.innerHTML).toContain('캡션');
    expect(body.innerHTML).not.toContain('onload');
    expect(body.innerHTML).not.toContain('onclick');
    expect(body.innerHTML).not.toContain('steal');
  });

  it('keeps edited content untouched when an async save rejects', async () => {
    const editableDoc: EditorDocument = { ...base, status: 'draft' };
    const onSave = vi.fn(async (_input: EditorSaveInput) => { throw new Error('boom'); });
    render(<BlogEditor initialDocument={editableDoc} onSave={onSave} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    const prose = document.querySelector('.ProseMirror') as HTMLElement;
    prose.focus();
    await userEvent.type(prose, '추가 입력');
    await userEvent.click(screen.getByRole('button', { name: '임시 저장' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('처리하지 못했습니다'));
    expect(prose.textContent).toContain('추가 입력');
    expect(prose.textContent).toContain('일반 본문');
    expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
    expect(document.querySelector('.be-status')?.textContent).toContain('초안');
  });

  it('sanitizeLegacy keeps figcaption inside gallery figures', () => {
    const clean = sanitizeLegacy(LEGACY_HTML);
    expect(clean).toContain('<figcaption>갤러리 캡션</figcaption>');
    expect(clean).toContain('wp-block-gallery');
    expect(clean).toContain('<thead>');
    expect(clean).toContain('wp-block-pullquote');
  });
});
