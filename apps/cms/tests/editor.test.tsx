import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlogEditor, sanitizeLegacy } from '@/components/blog-editor';
import type { EditorDocument, EditorSaveInput, MediaAsset } from '@/contracts/cms';

beforeEach(()=>vi.spyOn(window,'confirm').mockReturnValue(true));

// jsdom lacks layout; ProseMirror needs these to measure positions.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  window.Range.prototype.getBoundingClientRect = () => rect;
  window.Range.prototype.getClientRects = () => ({ item: () => null, length: 0, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  window.Element.prototype.getClientRects = function () { return { item: () => null, length: 0, [Symbol.iterator]: [][Symbol.iterator] } as unknown as DOMRectList; };
  document.elementFromPoint = () => null;
});

const doc: EditorDocument = {
  id: 'doc-1', source: 'wordpress', sourceId: 7, publicId: null, resource: 'stories.rescue',
  title: '테스트 글', status: 'draft', category: 'rescue', author: '테스트', createdAt: null,
  modifiedAt: null, publishedAt: null, publicUrl: null, version: '3',
  operations: { view: true, create: true, edit: true, delete: false },
  html: '<p>본문 내용</p>', compatibility: { editable: true, warnings: [] },
};

const mediaUrl = (id: number) => `https://weact-new.devfor.link/wp-json/weact/v1/cms-media/7/${id}/11111111-1111-4111-8111-111111111111/v1/${'a'.repeat(64)}/detail_1600.webp`;
const asset: MediaAsset = { id: 9, url: mediaUrl(9), alt: 'alt', caption: '', width: 320, height: 200 };

describe('BlogEditor', () => {
  it('renders the Korean toolbar and title', async () => {
    render(<BlogEditor allowPublish={true} initialDocument={doc} />);
    for (const label of ['굵게', '기울임', '· 목록', '1. 목록', '사진', '갤러리', '표', '링크', '임시 저장', '미리보기', '게시']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('테스트 글');
    await waitFor(() => expect(document.querySelector('.ProseMirror')?.textContent).toContain('본문 내용'));
  });

  it('disables actions when their handlers are absent', () => {
    render(<BlogEditor allowPublish={true} initialDocument={doc} />);
    expect((screen.getByRole('button', { name: '임시 저장' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '게시' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '미리보기' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '사진' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('hides the body entirely without view permission', () => {
    render(<BlogEditor allowPublish={true} initialDocument={{ ...doc, operations: { ...doc.operations, view: false } }} />);
    expect(screen.getByRole('alert').textContent).toContain('볼 권한이 없습니다');
    expect(document.querySelector('.be-legacy')).toBeNull();
    expect(document.querySelector('.ProseMirror')).toBeNull();
  });

  it('is read-only without edit permission and shows no save/photo buttons', () => {
    render(<BlogEditor allowPublish={true} initialDocument={{ ...doc, operations: { ...doc.operations, edit: false } }} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByRole('button', { name: '임시 저장' })).toBeNull();
    expect(screen.queryByRole('button', { name: '사진' })).toBeNull();
    expect(document.querySelector('.be-legacy')?.textContent).toContain('본문 내용');
  });

  it('renders read-only sanitized original with warnings when not compatible', () => {
    render(<BlogEditor allowPublish={true} initialDocument={{
      ...doc,
      html: '<p>본문 <script>alert(1)</script><a href="javascript:evil()">링크</a></p>',
      compatibility: { editable: false, warnings: ['레거시 단축코드 포함'] },
    }} />);
    const body = document.querySelector('.be-legacy')!;
    expect(screen.getByRole('alert').textContent).toContain('레거시 단축코드 포함');
    expect(body.innerHTML).not.toContain('script');
    expect(body.innerHTML).not.toContain('javascript:');
    expect(body.textContent).toContain('본문');
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('sanitizes legacy HTML directly', () => {
    const clean = sanitizeLegacy('<p onclick="x()">a<script>b()</script><img src="https://i.test/x.webp" onerror="y()"></p>');
    expect(clean).toContain('<p>a');
    expect(clean).not.toContain('script');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('https://i.test/x.webp');
  });

  it('preserves table spans, captions and image classes in legacy HTML', () => {
    const clean = sanitizeLegacy('<table><caption>표 설명</caption><tr><td colspan="2" rowspan="2">셀</td></tr></table><img class="wp-image-42 size-large" src="https://i.test/x.webp">');
    expect(clean).toContain('<caption>표 설명</caption>');
    expect(clean).toContain('colspan="2"');
    expect(clean).toContain('rowspan="2"');
    expect(clean).toContain('wp-image-42');
  });

  it('saves draft intent with version and current html', async () => {
    const onSave = vi.fn(async (_input: EditorSaveInput) => ({ ...doc, version: '4' }));
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: '임시 저장' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const input = onSave.mock.calls[0]![0];
    expect(input.intent).toBe('draft');
    expect(input.version).toBe('3');
    expect(input.id).toBe('doc-1');
    expect(input.html).toContain('본문 내용');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('임시 저장했습니다'));
  });

  it('publishes with publish intent', async () => {
    const onSave = vi.fn(async (_input: EditorSaveInput) => ({ ...doc, status: 'publish' as const, version: '4' }));
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: '게시' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]![0].intent).toBe('publish');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('게시했습니다'));
  });

  it('offers plain save instead of draft for published documents', async () => {
    const published = { ...doc, status: 'publish' as const };
    const onSave = vi.fn(async (_input: EditorSaveInput) => ({ ...published, version: '4' }));
    render(<BlogEditor allowPublish={true} initialDocument={published} onSave={onSave} />);
    expect(screen.queryByRole('button', { name: '임시 저장' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]![0].intent).toBe('save');
  });

  it('dedupes a second click while a save is in flight', async () => {
    let release!: () => void;
    const onSave = vi.fn((_input: EditorSaveInput) => new Promise<EditorDocument>((resolve) => { release = () => resolve({ ...doc, version: '4' }); }));
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    const button = screen.getByRole('button', { name: '임시 저장' });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(onSave).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('임시 저장'));
  });

  it('keeps the dirty flag when content changed during an in-flight save', async () => {
    let release!: () => void;
    const onSave = vi.fn((_input: EditorSaveInput) => new Promise<EditorDocument>((resolve) => { release = () => resolve({ ...doc, version: '4' }); }));
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: '임시 저장' }));
    const prose = document.querySelector('.ProseMirror') as HTMLElement;
    prose.focus();
    await userEvent.type(prose, '추가');
    release();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('임시 저장'));
    expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
  });

  it('keeps input and reports failure when save rejects', async () => {
    const onSave = vi.fn(async (_input: EditorSaveInput) => { throw new Error('conflict detected'); });
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: '게시' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('처리하지 못했습니다'));
    expect(screen.getByRole('status').textContent).not.toContain('conflict detected');
    expect(document.querySelector('.ProseMirror')?.textContent).toContain('본문 내용');
    expect(document.querySelector('.be-status')?.textContent).toContain('초안');
  });

  it('rolls back to the stored status when publish fails', async () => {
    const onSave = vi.fn(async (_input: EditorSaveInput) => { throw new Error('publish denied'); });
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: '게시' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('처리하지 못했습니다'));
    expect(document.querySelector('.be-status')?.textContent).toContain('초안');
    expect(screen.getByRole('button', { name: '임시 저장' })).toBeTruthy();
  });

  it('opens the server preview URL in a same-origin sandboxed frame', async () => {
    const onPreview = vi.fn(async (_input: EditorSaveInput) => '/preview/doc-1?nonce=x');
    render(<BlogEditor allowPublish={true} initialDocument={doc} onPreview={onPreview} />);
    await userEvent.click(screen.getByRole('button', { name: '미리보기' }));
    await waitFor(() => expect(document.querySelector('.be-preview-frame')).toBeTruthy());
    expect((document.querySelector('.be-preview-frame') as HTMLIFrameElement).src).toBe(window.location.origin + '/preview/doc-1?nonce=x');
    expect(onPreview.mock.calls[0]![0].intent).toBe('save');
  });

  it('rejects a cross-origin or non-http preview URL', async () => {
    const onPreview = vi.fn(async (_input: EditorSaveInput) => 'https://evil.test/steal');
    render(<BlogEditor allowPublish={true} initialDocument={doc} onPreview={onPreview} />);
    await userEvent.click(screen.getByRole('button', { name: '미리보기' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('미리보기 주소를 확인할 수 없습니다'));
    expect(document.querySelector('.be-preview-frame')).toBeNull();
  });

  it('inserts uploaded images into the document', async () => {
    const onUpload = vi.fn(async () => [asset]);
    render(<BlogEditor allowPublish={true} initialDocument={doc} onUpload={onUpload} />);
    const input = document.querySelector('input[type=file]:not([multiple])') as HTMLInputElement;
    await userEvent.upload(input, new File(['x'], 'a.webp', { type: 'image/webp' }));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('.ProseMirror img')).toBeTruthy());
    expect((document.querySelector('.ProseMirror img') as HTMLImageElement).src).toBe(mediaUrl(9));
  });

  it('inserts multiple gallery uploads in order', async () => {
    const onUpload = vi.fn(async () => [asset, { ...asset, id: 10, url: mediaUrl(10) }]);
    render(<BlogEditor allowPublish={true} initialDocument={doc} onUpload={onUpload} />);
    const input = document.querySelector('input[type=file][multiple]') as HTMLInputElement;
    await userEvent.upload(input, [new File(['x'], 'a.webp', { type: 'image/webp' }), new File(['x'], 'b.webp', { type: 'image/webp' })]);
    await waitFor(() => expect(document.querySelectorAll('.ProseMirror img').length).toBe(2));
    expect((document.querySelectorAll('.ProseMirror img')[1] as HTMLImageElement).src).toBe(mediaUrl(10));
  });

  it('sends the edited title and blocks category changes', async () => {
    const onSave = vi.fn(async (input: EditorSaveInput) => ({ ...doc, ...input, version: '4' }));
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={onSave} />);
    await userEvent.clear(screen.getByLabelText('제목'));
    await userEvent.type(screen.getByLabelText('제목'), '새 제목');
    expect((screen.getByLabelText('분류') as HTMLSelectElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: '게시' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]![0].title).toBe('새 제목');
    expect(onSave.mock.calls[0]![0].category).toBe('rescue');
    expect(onSave.mock.calls[0]![0].resource).toBe('stories.rescue');
  });

  it('marks the document dirty after typing', async () => {
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={vi.fn(async () => doc)} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    const prose = document.querySelector('.ProseMirror') as HTMLElement;
    prose.focus();
    await userEvent.type(prose, '추가');
    await waitFor(() => expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경'));
  });

  it('disables save buttons during IME composition', async () => {
    render(<BlogEditor allowPublish={true} initialDocument={doc} onSave={vi.fn(async () => doc)} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    const prose = document.querySelector('.ProseMirror') as HTMLElement;
    prose.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    await waitFor(() => expect((screen.getByRole('button', { name: '게시' }) as HTMLButtonElement).disabled).toBe(true));
    prose.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await waitFor(() => expect((screen.getByRole('button', { name: '게시' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('keeps formatting tools fixed while document information scrolls with the page', () => {
    render(<BlogEditor allowPublish={true} initialDocument={doc} />);
    const sticky = document.querySelector('.be-sticky');
    expect(sticky).toBeTruthy();
    expect(sticky!.querySelectorAll('[role=toolbar]').length).toBe(1);
    expect(screen.getByRole('toolbar',{name:'서식 도구'}).closest('.be-sticky')).toBe(sticky);
    expect(screen.getByRole('toolbar',{name:'문서 정보'}).closest('.be-sticky')).toBeNull();
  });

  it('offers a media shelf when media are provided', async () => {
    render(<BlogEditor allowPublish={true} initialDocument={doc} media={[asset]} />);
    const shelf = screen.getByLabelText('미디어 보관함');
    expect(shelf).toBeTruthy();
    await userEvent.click(shelf.querySelector('button')!);
    await waitFor(() => expect(document.querySelector('.ProseMirror img')).toBeTruthy());
  });
  it('rejects a mixed unsafe gallery response before inserting any photo', async () => {
    const onUpload = vi.fn(async () => [asset, { ...asset, id: 10, url: 'https://tracker.example/private-token' }]);
    render(<BlogEditor allowPublish={true} initialDocument={doc} onUpload={onUpload} />);
    const input = document.querySelector('input[type=file][multiple]') as HTMLInputElement;
    await userEvent.upload(input, [new File(['x'], 'a.webp', { type: 'image/webp' })]);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('입력은 그대로 유지'));
    expect(document.querySelectorAll('.ProseMirror img').length).toBe(0);
    expect(document.body.textContent).not.toContain('private-token');
  });
});
