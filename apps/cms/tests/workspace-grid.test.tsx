import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContentGrid } from '@/components/content-grid';
import type { CmsFilters, CmsResource, ContentPage, ContentSummary, Operations } from '@/contracts/cms';

const ops = (partial: Partial<Operations> = {}): Operations => ({
  view: true, create: false, edit: false, delete: false, ...partial,
});

const resource: CmsResource = {
  id: 'stories.rescue', label: '구조 소식', group: '소식 분류', type: 'stories',
  placement: '구조 소식', publicUrl: '/?view=stories&tab=rescue',
  operations: ops({ create: true, edit: true }),
};

const filters: CmsFilters = { q: '', status: 'all', sort: 'modified_desc' };

function item(partial: Partial<ContentSummary> = {}): ContentSummary {
  return {
    id: 'c1', source: 'wordpress', sourceId: 11, publicId: '00000000-0000-4000-8000-000000000001',
    resource: 'stories.rescue', title: '구조 이야기', status: 'publish', category: 'rescue',
    author: '에디터', createdAt: '2026-01-01T00:00:00Z', modifiedAt: '2026-10-01T03:00:00Z',
    publishedAt: '2026-10-01T03:00:00Z', publicUrl: '/?content=x', version: 'v1',
    operations: ops({ edit: true }), ...partial,
  };
}

function page(items: ContentSummary[], total = items.length, pageNum = 1): ContentPage {
  return { items, total, page: pageNum, perPage: 20, hasMore: total > pageNum * 20 };
}

const base = {
  resource, result: null as ContentPage | null, loading: false, error: null as string | null,
  filters, onFiltersChange: vi.fn(), onPageChange: vi.fn(), onRetry: vi.fn(),
};

describe('ContentGrid', () => {
  it('renders Korean columns and row values', () => {
    const { container } = render(
      <ContentGrid {...base} result={page([item({ title: '제목 <b>x</b>', author: '작성<script>' })])} />,
    );
    const table = screen.getByRole('table', { name: '콘텐츠 목록' });
    for (const header of ['제목', '상태', '분류', '작성자', '수정일', '공개 위치']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeTruthy();
    }
    expect(within(table).getByText('제목 <b>x</b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(within(table).getByText('공개')).toBeTruthy();
    expect(within(table).getByText('구조 소식')).toBeTruthy();
    expect(within(table).getByText('작성<script>')).toBeTruthy();
    expect(within(table).getByRole('link', { name: '공개 위치' }).getAttribute('href')).toBe('/?content=x');
  });

  it('shows loading, empty, error with retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(<ContentGrid {...base} loading result={null} onRetry={onRetry} />);
    expect(screen.getByRole('status').textContent).toMatch(/목록을 불러오는 중/);
    rerender(<ContentGrid {...base} result={page([])} onRetry={onRetry} />);
    expect(screen.getByText('표시할 콘텐츠가 없습니다.')).toBeTruthy();
    rerender(<ContentGrid {...base} error="일시 오류" result={null} onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toMatch(/일시 오류/);
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('wires filters and pagination', async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const onPageChange = vi.fn();
    render(
      <ContentGrid
        {...base}
        result={page([item()], 40, 1)}
        onFiltersChange={onFiltersChange}
        onPageChange={onPageChange}
      />,
    );
    fireEvent.change(screen.getByLabelText('제목 검색'), { target: { value: '구조' } });
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ q: '구조' }));
    await user.selectOptions(screen.getByLabelText('상태'), 'draft');
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft' }));
    expect(screen.getByText(/전체 40건/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '다음 페이지' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('hides create and edit when callbacks or ops missing', () => {
    const readonlyResource: CmsResource = { ...resource, operations: ops({ view: true }) };
    const readonlyItem = item({ operations: ops({ view: true }) });
    const { rerender } = render(
      <ContentGrid
        {...base}
        resource={readonlyResource}
        result={page([readonlyItem])}
        onEdit={vi.fn()}
        onCreate={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: '수정' })).toBeNull();
    expect(screen.queryByRole('button', { name: '새 글 작성' })).toBeNull();
    rerender(
      <ContentGrid {...base} result={page([item()])} onEdit={vi.fn()} onCreate={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: '수정' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '새 글 작성' })).toBeTruthy();
  });
});

