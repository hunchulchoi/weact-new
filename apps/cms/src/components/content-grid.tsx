'use client';

import './workspace.css';
import './grid-columns.css';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type VisibilityState,
} from '@tanstack/react-table';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  CmsFilters,
  CmsStatus,
  ContentGridProps,
  ContentSummary,
  StoryCategory,
} from '@/contracts/cms';

const STATUS_LABEL: Record<CmsStatus, string> = {
  publish: '공개',
  draft: '임시저장',
  private: '비공개',
  pending: '검토중',
  future: '예약',
  trash: '휴지통',
};

const CATEGORY_LABEL: Record<StoryCategory, string> = {
  rescue: '구조 소식',
  animal_updates: '구조 동물 소식',
  press: '언론 보도',
  notice: '공지사항',
  report: '활동 보고',
};

const STATUS_OPTIONS: Array<{ value: CmsFilters['status']; label: string }> = [
  { value: 'all', label: '모든 상태' },
  { value: 'publish', label: '공개' },
  { value: 'draft', label: '임시저장' },
  { value: 'private', label: '비공개' },
  { value: 'pending', label: '검토중' },
  { value: 'future', label: '예약' },
  { value: 'trash', label: '휴지통' },
];

const SORT_OPTIONS: Array<{ value: CmsFilters['sort']; label: string }> = [
  { value: 'modified_desc', label: '수정일 최신순' },
  { value: 'modified_asc', label: '수정일 오래된순' },
  { value: 'published_desc', label: '공개일 최신순' },
  { value: 'title_asc', label: '제목 가나다순' },
  { value: 'title_desc', label: '제목 역순' },
];

const OPTIONAL_COLUMNS = [
  { id: 'author', label: '작성자' },
  { id: 'modifiedAt', label: '수정일' },
  { id: 'publicUrl', label: '공개 위치' },
] as const;
const DEFAULT_COLUMNS: VisibilityState = { author: true, modifiedAt: true, publicUrl: true };

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function ContentGrid({
  resource,
  result,
  loading,
  error,
  filters,
  onFiltersChange,
  onPageChange,
  onRetry,
  onEdit,
  onCreate,
}: ContentGridProps) {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(DEFAULT_COLUMNS);
  const [columnsExpanded, setColumnsExpanded] = useState(false);
  const columnsId = useId();
  const columnsToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setColumnVisibility(DEFAULT_COLUMNS);
    setColumnsExpanded(false);
  }, [resource.id]);
  const canCreate = Boolean(onCreate) && resource.operations.create;
  const columns = useMemo<ColumnDef<ContentSummary>[]>(() => {
    const cols: ColumnDef<ContentSummary>[] = [
      {
        id: 'title',
        enableHiding: false,
        header: '제목',
        cell: ({ row }) => row.original.title,
      },
      {
        id: 'status',
        enableHiding: false,
        header: '상태',
        cell: ({ row }) => STATUS_LABEL[row.original.status] ?? row.original.status,
      },
      {
        id: 'category',
        enableHiding: false,
        header: '분류',
        cell: ({ row }) =>
          row.original.category ? CATEGORY_LABEL[row.original.category] : '—',
      },
      {
        id: 'author',
        header: '작성자',
        cell: ({ row }) => row.original.author ?? '—',
      },
      {
        id: 'modifiedAt',
        header: '수정일',
        cell: ({ row }) => formatDate(row.original.modifiedAt),
      },
      {
        id: 'publicUrl',
        header: '공개 위치',
        cell: ({ row }) =>
          row.original.publicUrl ? (
            <a href={row.original.publicUrl} target="_blank" rel="noreferrer">
              공개 위치
            </a>
          ) : (
            '—'
          ),
      },
    ];
    cols.push({
      id: 'actions',
      enableHiding: false,
      header: '작업',
      cell: ({ row }) =>
        onEdit && row.original.operations.view ? (
          <button
            type="button"
            className="weact-workspace__btn"
            onClick={() => onEdit(row.original.id)}
          >
            {row.original.operations.edit ? '수정' : '보기'}
          </button>
        ) : null,
    });
    return cols;
  }, [onEdit]);

  const table = useReactTable({
    data: result?.items ?? [],
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
  });

  const page = result?.page ?? 1;
  const total = result?.total ?? 0;
  const hasPrev = page > 1;
  const hasNext = Boolean(result?.hasMore);

  return (
    <div className="weact-grid">
      <div className="weact-grid__toolbar">
        <label className="weact-grid__field">
          제목 검색
          <input
            value={filters.q}
            onChange={(event) => onFiltersChange({ ...filters, q: event.target.value })}
          />
        </label>
        <div className="weact-grid__columns">
          <button
            ref={columnsToggle}
            type="button"
            className="weact-workspace__btn weact-grid__columns-toggle"
            aria-expanded={columnsExpanded}
            aria-controls={columnsId}
            onClick={() => setColumnsExpanded((expanded) => !expanded)}
          >
            표시할 열
          </button>
          <fieldset
            id={columnsId}
            className="weact-grid__columns-options"
            hidden={!columnsExpanded}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setColumnsExpanded(false);
                columnsToggle.current?.focus();
              }
            }}
          >
            <legend>표시할 열</legend>
            {OPTIONAL_COLUMNS.map(({ id, label }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={table.getColumn(id)?.getIsVisible() ?? true}
                  onChange={table.getColumn(id)?.getToggleVisibilityHandler()}
                />
                {label}
              </label>
            ))}
          </fieldset>
        </div>
        <label className="weact-grid__field">
          상태
          <select
            value={filters.status}
            onChange={(event) =>
              onFiltersChange({ ...filters, status: event.target.value as CmsFilters['status'] })
            }
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="weact-grid__field">
          정렬
          <select
            value={filters.sort}
            onChange={(event) =>
              onFiltersChange({ ...filters, sort: event.target.value as CmsFilters['sort'] })
            }
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {canCreate ? (
          <button
            type="button"
            className="weact-workspace__btn weact-workspace__btn--primary"
            onClick={onCreate}
          >
            새 글 작성
          </button>
        ) : null}
      </div>

      {loading ? (
        <p className="weact-grid__state" role="status">
          목록을 불러오는 중
        </p>
      ) : null}

      {!loading && error ? (
        <div className="weact-grid__state weact-grid__state--error" role="alert">
          <p>{error}</p>
          <button type="button" className="weact-workspace__btn" onClick={onRetry}>
            다시 시도
          </button>
        </div>
      ) : null}

      {!loading && !error && result && result.items.length === 0 ? (
        <p className="weact-grid__state">표시할 콘텐츠가 없습니다.</p>
      ) : null}

      {!loading && !error && result && result.items.length > 0 ? (
        <>
          <div className="weact-grid__table-wrap">
            <table className="weact-grid__table" aria-label="콘텐츠 목록">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th key={header.id} scope="col">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="weact-grid__pager">
            <span>
              전체 {total}건 · {page}페이지
            </span>
            <div className="weact-grid__pager-actions">
              <button
                type="button"
                className="weact-workspace__btn"
                disabled={!hasPrev}
                onClick={() => onPageChange(page - 1)}
              >
                이전 페이지
              </button>
              <button
                type="button"
                className="weact-workspace__btn"
                disabled={!hasNext}
                onClick={() => onPageChange(page + 1)}
              >
                다음 페이지
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
