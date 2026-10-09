import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlogEditor } from '@/components/blog-editor';
import { EditorRequestError } from '@/lib/editor/request-error';
import type { EditorDocument, EditorSaveInput } from '@/contracts/cms';

// jsdom lacks layout; ProseMirror needs these to measure positions.
beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
  window.Range.prototype.getBoundingClientRect = () => rect;
  window.Range.prototype.getClientRects = () => ({ item: () => null, length: 0, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  window.Element.prototype.getClientRects = function () { return { item: () => null, length: 0, [Symbol.iterator]: [][Symbol.iterator] } as unknown as DOMRectList; };
  document.elementFromPoint = () => null;
});

const doc: EditorDocument = {
  id: 'doc-7', source: 'wordpress', sourceId: 21, publicId: null, resource: 'stories.rescue',
  title: '충돌 테스트 글', status: 'draft', category: 'rescue', author: '테스트', createdAt: null,
  modifiedAt: null, publishedAt: null, publicUrl: null, version: '5',
  operations: { view: true, create: true, edit: true, delete: false },
  html: '<p>기존 본문</p>', compatibility: { editable: true, warnings: [] },
};

async function saveOnce(error: EditorRequestError | Error) {
  const onSave = vi.fn(async (_input: EditorSaveInput) => { throw error; });
  render(<BlogEditor initialDocument={doc} onSave={onSave} />);
  await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
  const prose = document.querySelector('.ProseMirror') as HTMLElement;
  prose.focus();
  await userEvent.type(prose, '추가');
  await userEvent.click(screen.getByRole('button', { name: '임시 저장' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).not.toBe(''));
  return { onSave, prose };
}

describe('BlogEditor request-error handling', () => {
  it('shows the Korean conflict message without leaking the raw error', async () => {
    const { prose } = await saveOnce(new EditorRequestError('CONFLICT', 'version mismatch at row 42 uuid abc'));
    const status = screen.getByRole('status').textContent!;
    expect(status).toContain('다른 곳에서 수정된 글입니다');
    expect(status).toContain('입력은 그대로 유지됩니다');
    expect(status).not.toContain('version mismatch');
    expect(status).not.toContain('abc');
    expect(prose.textContent).toContain('추가');
    expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
    expect(document.querySelector('.be-status')?.textContent).toContain('초안');
  });

  it('does not silently refresh the version for a retry after conflict', async () => {
    let call = 0;
    const inputs: EditorSaveInput[] = [];
    const onSave = vi.fn(async (input: EditorSaveInput) => {
      inputs.push(input);
      call += 1;
      if (call === 1) throw new EditorRequestError('CONFLICT');
      return { ...doc, version: '6' };
    });
    render(<BlogEditor initialDocument={doc} onSave={onSave} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    const button = screen.getByRole('button', { name: '임시 저장' });
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('다른 곳에서 수정된 글입니다'));
    await userEvent.click(button);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(inputs[0]!.version).toBe('5');
    expect(inputs[1]!.version).toBe('5');
  });

  it('keeps edited state and shows a permission message for FORBIDDEN', async () => {
    const { prose } = await saveOnce(new EditorRequestError('FORBIDDEN', 'denied: post 21 edit_post'));
    const status = screen.getByRole('status').textContent!;
    expect(status).toContain('수정할 권한이 없습니다');
    expect(status).not.toContain('denied');
    expect(prose.textContent).toContain('추가');
    expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
  });

  it('keeps edited state and asks to log in again for AUTH_REQUIRED', async () => {
    const { prose } = await saveOnce(new EditorRequestError('AUTH_REQUIRED', '401 Unauthorized'));
    const status = screen.getByRole('status').textContent!;
    expect(status).toContain('다시 로그인');
    expect(status).not.toContain('401');
    expect(prose.textContent).toContain('추가');
  });

  it('uses the generic Korean message for plain errors', async () => {
    await saveOnce(new Error('DB write failed at table weact'));
    const status = screen.getByRole('status').textContent!;
    expect(status).toContain('처리하지 못했습니다');
    expect(status).not.toContain('table weact');
  });

  it('uses the generic Korean message for unrecognized error codes', async () => {
    await saveOnce(new EditorRequestError('RATE_LIMITED', 'internal detail'));
    const status = screen.getByRole('status').textContent!;
    expect(status).toContain('처리하지 못했습니다');
    expect(status).not.toContain('internal detail');
  });
});
