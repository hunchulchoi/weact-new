'use client';

import './workspace.css';
import './grid-columns.css';
import './grid-bulk-publication.css';
import {GridPageJump} from './GridPageJump';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  CmsFilters,
  CmsStatus,
  ContentGridProps,
  CmsGridColumnVisibility,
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
  archived: '보관됨',
  hidden: '숨김',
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
  { value: 'archived', label: '보관됨' },
  { value: 'hidden', label: '숨김' },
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
const DEFAULT_COLUMNS: CmsGridColumnVisibility = { author: true, modifiedAt: true, publicUrl: true };
const BULK_RESOURCES = new Set(['stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report']);
type BulkIntent = Parameters<NonNullable<ContentGridProps['onBulkPublication']>>[0];
type BulkTargets = Parameters<NonNullable<ContentGridProps['onBulkPublication']>>[1];
type BulkConfirmation = { key: string; intent: BulkIntent; targets: BulkTargets };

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
  onBulkPublication,
  bulkBusy = false,
  columnVisibility: controlledVisibility,
  onColumnVisibilityChange,
  returnFocus,
}: ContentGridProps) {
  const [localVisibility, setLocalVisibility] = useState<CmsGridColumnVisibility>(DEFAULT_COLUMNS);
  const requestedVisibility=controlledVisibility??localVisibility;
  const columnVisibility:CmsGridColumnVisibility={author:requestedVisibility.author!==false,modifiedAt:requestedVisibility.modifiedAt!==false,publicUrl:requestedVisibility.publicUrl!==false};
  const [columnsExpanded, setColumnsExpanded] = useState(false);
  const columnsId = useId();
  const selectionScopeId = useId();
  const columnsToggle = useRef<HTMLButtonElement>(null);
  const queryInput = useRef<HTMLInputElement>(null);
  const gridRoot=useRef<HTMLDivElement>(null),rowActions=useRef(new Map<string,HTMLButtonElement>()),consumedFocus=useRef(new WeakSet<object>());
  const queryComposing = useRef(false);
  const [filterComposing, setFilterComposing] = useState(false);
  useEffect(() => {
    setLocalVisibility(DEFAULT_COLUMNS);
    setColumnsExpanded(false);
    queryComposing.current = false;
    setFilterComposing(false);
  }, [resource.id]);
  const showBulk = Boolean(onBulkPublication) && BULK_RESOURCES.has(resource.id);
  const canBulk = showBulk && resource.operations.view && resource.operations.edit && !loading && !error;
  const eligible = new Map<string, ContentSummary>();
  if (canBulk && result && result.items.length <= 20 && new Set(result.items.map(row => row.id)).size === result.items.length) {
    for (const row of result.items) {
      if (row.resource === resource.id && row.operations.view && row.operations.edit && (row.status === 'draft' || row.status === 'publish') && !eligible.has(row.id)) eligible.set(row.id, row);
    }
  }
  const selectionKey = JSON.stringify([resource.id, resource.operations.view, resource.operations.edit, showBulk, filters, result?.page, result?.perPage, result?.items.map(row => [row.id, row.version, row.title, row.status, row.resource, row.operations.view, row.operations.edit]), loading, error]);
  const [selection, setSelection] = useState<{key:string;ids:string[]}>({key:selectionKey,ids:[]});
  const [confirmation, setConfirmation] = useState<BulkConfirmation|null>(null);
  const confirmRef = useRef<BulkConfirmation|null>(null);
  const operationState = useRef({key:selectionKey,busy:bulkBusy});
  operationState.current = {key:selectionKey,busy:bulkBusy};
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const publicationTrigger = useRef<HTMLButtonElement|null>(null);
  const restoreTriggerFocus = useRef(false);
  const dialogTitleId = useId();
  const selectedIds = selection.key === selectionKey ? selection.ids.filter(id => eligible.has(id)) : [];
  const selectedTargets:BulkTargets = selectedIds.map(id => {
    const row = eligible.get(id)!;
    return {id:row.id,version:row.version,title:row.title,status:row.status as 'draft'|'publish'};
  });
  const activeConfirmation = confirmation?.key === selectionKey && !bulkBusy ? confirmation : null;
  const locked = bulkBusy || Boolean(activeConfirmation);
  const resetFrame = {key:selectionKey, callback:onFiltersChange, filters:JSON.stringify(filters), resource:JSON.stringify(resource)};
  const latestReset = useRef(resetFrame);
  latestReset.current = resetFrame;
  const hasSearchConditions = filters.q !== '' || filters.status !== 'all';
  function resetFilters(button:HTMLButtonElement) {
    if (latestReset.current !== resetFrame || operationState.current.key !== resetFrame.key || operationState.current.busy
      || locked || queryComposing.current || !resource.operations.view || !hasSearchConditions
      || JSON.stringify(filters) !== resetFrame.filters || JSON.stringify(resource) !== resetFrame.resource
      || !button.isConnected || button.closest('[inert],[aria-disabled="true"]')) return;
    onFiltersChange({...filters, q:'', status:'all'});
    const input = queryInput.current;
    if (input?.isConnected && !input.disabled && !input.closest('[inert],[aria-disabled="true"]')) input.focus();
  }
  const canPublish = selectedTargets.length > 0 && selectedTargets.every(row => row.status === 'draft');
  const canHide = selectedTargets.length > 0 && selectedTargets.every(row => row.status === 'publish');
  useEffect(() => {
    setSelection({key:selectionKey,ids:[]});
    setConfirmation(null);
    confirmRef.current = null;
  }, [selectionKey]);
  useEffect(() => {
    if (bulkBusy) { setConfirmation(null); confirmRef.current = null; }
  }, [bulkBusy]);
  useEffect(() => {
    if (activeConfirmation) confirmButton.current?.focus();
    else if (restoreTriggerFocus.current) {restoreTriggerFocus.current = false;publicationTrigger.current?.focus();}
  }, [activeConfirmation]);
  function choose(id:string,checked:boolean) {
    if (locked || !eligible.has(id)) return;
    setSelection({key:selectionKey,ids:checked ? Array.from(new Set([...selectedIds,id])) : selectedIds.filter(value => value !== id)});
  }
  function ask(intent:BulkIntent,trigger:HTMLButtonElement) {
    if (locked || !canBulk || (intent === 'publish' ? !canPublish : !canHide)) return;
    const value:BulkConfirmation = {key:selectionKey,intent,targets:selectedTargets.map(row => ({...row}))};
    publicationTrigger.current = trigger;
    confirmRef.current = value;
    setConfirmation(value);
  }
  function cancel() {
    confirmRef.current = null;
    restoreTriggerFocus.current = true;
    setConfirmation(null);
  }
  function execute() {
    const value = confirmRef.current;
    if (!value || operationState.current.busy || value.key !== operationState.current.key || !onBulkPublication) return;
    confirmRef.current = null;
    setConfirmation(null);
    setSelection({key:selectionKey,ids:[]});
    onBulkPublication(value.intent,value.targets.map(row => ({...row})));
  }
  // An explicit return owns one focus attempt after the fresh current page is ready.
  useLayoutEffect(()=>{
    if(!returnFocus||consumedFocus.current.has(returnFocus.token)||loading||error||!result)return;
    consumedFocus.current.add(returnFocus.token);
    const active=document.activeElement;
    if(locked||queryComposing.current||!resource.operations.view||active&&active!==document.body&&active!==returnFocus.origin)return;
    const row=result.items.find(item=>item.id===returnFocus.id&&item.resource===resource.id&&item.operations.view);
    const target=row?rowActions.current.get(row.id)??queryInput.current:queryInput.current;
    if(target?.isConnected&&gridRoot.current?.contains(target)&&!target.disabled&&!target.closest('[inert],[aria-disabled="true"]'))target.focus();
  },[returnFocus,result,loading,error,locked,filterComposing,resource]);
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
            ref={node=>{if(node)rowActions.current.set(row.original.id,node);else rowActions.current.delete(row.original.id);}}
            disabled={locked}
            onClick={() => onEdit(row.original.id)}
          >
            {row.original.operations.edit ? '수정' : '보기'}
          </button>
        ) : null,
    });
    return cols;
  }, [onEdit, locked]);

  const table = useReactTable({
    data: result?.items ?? [],
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: (update) => {
      const next=typeof update==='function'?update(columnVisibility):update;
      const visibility:CmsGridColumnVisibility={author:next.author!==false,modifiedAt:next.modifiedAt!==false,publicUrl:next.publicUrl!==false};
      if(controlledVisibility===undefined)setLocalVisibility(visibility);
      onColumnVisibilityChange?.(visibility);
    },
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
  });

  const page = result?.page ?? 1;
  const total = result?.total ?? 0;
  const hasPrev = page > 1;
  const hasNext = Boolean(result?.hasMore);
  const pageFrameProof=JSON.stringify([resource,filters,result,loading,error,locked]);
  const pageFrame={proof:pageFrameProof,callback:onPageChange};
  const latestPageFrame=useRef(pageFrame);latestPageFrame.current=pageFrame;
  const maxJumpPage=result&&Number.isSafeInteger(result.total)&&result.total>=0&&Number.isSafeInteger(result.perPage)&&result.perPage>0
    ?Math.min(100000,Math.max(1,Math.ceil(result.total/result.perPage))):0;

  return (
    <div className="weact-grid" ref={gridRoot}>
      <div inert={Boolean(activeConfirmation)}>
      <div className="weact-grid__toolbar"
        onCompositionStartCapture={event => {if(!event.currentTarget.closest('[inert],[aria-disabled="true"]')){queryComposing.current=true;setFilterComposing(true);}}}
        onCompositionEndCapture={() => {queryComposing.current=false;setFilterComposing(false);}}>
        <label className="weact-grid__field">
          제목 검색
          <input
            ref={queryInput}
            disabled={locked}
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
            disabled={locked}
            onClick={() => setColumnsExpanded((expanded) => !expanded)}
          >
            표시할 열
          </button>
          <fieldset
            id={columnsId}
            className="weact-grid__columns-options"
            hidden={!columnsExpanded}
            disabled={locked}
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
            disabled={locked}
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
            disabled={locked}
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
        <button
          type="button"
          className="weact-workspace__btn"
          disabled={locked || filterComposing || !resource.operations.view || !hasSearchConditions}
          title="제목 검색과 상태를 지웁니다. 정렬은 유지합니다."
          onKeyDown={event => {if(event.nativeEvent.isComposing || event.keyCode===229)event.preventDefault();}}
          onClick={event => resetFilters(event.currentTarget)}
        >검색 조건 초기화</button>
        {canCreate ? (
          <button
            type="button"
            className="weact-workspace__btn weact-workspace__btn--primary"
            disabled={locked}
            onClick={onCreate}
          >
            새 글 작성
          </button>
        ) : null}
      </div>
      {showBulk ? <section className="weact-grid__bulk" aria-label="현재 페이지 일괄 공개 설정">
        <p aria-live="polite">선택한 {selectedTargets.length}개 · 현재 페이지에서만 선택합니다.</p>
        {!loading && !error && result ? <p id={selectionScopeId}><span>현재 페이지 선택 가능 {eligible.size}개 / 표시된 글 {result.items.length}개</span><br/><span>수정할 수 있는 초안·공개 글만 선택할 수 있습니다.</span></p> : null}
        <div className="weact-grid__bulk-actions">
          <button type="button" className="weact-workspace__btn" disabled={locked || selectedIds.length === 0} onClick={() => {if(!locked)setSelection({key:selectionKey,ids:[]});}}>선택 해제</button>
          <button type="button" className="weact-workspace__btn" disabled={locked || !canBulk || !canPublish} onClick={event => ask('publish',event.currentTarget)}>선택한 글 공개</button>
          <button type="button" className="weact-workspace__btn" disabled={locked || !canBulk || !canHide} onClick={event => ask('private',event.currentTarget)}>선택한 글 숨김</button>
        </div>
        {selectedTargets.length > 0 && !canPublish && !canHide ? <p>같은 상태의 글을 선택해 주세요.</p> : null}
      </section> : null}

      {loading ? (
        <p className="weact-grid__state" role="status">
          목록을 불러오는 중
        </p>
      ) : null}

      {!loading && error ? (
        <div className="weact-grid__state weact-grid__state--error" role="alert">
          <p>{error}</p>
          <button type="button" className="weact-workspace__btn" disabled={locked} onClick={onRetry}>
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
                    {showBulk ? <th scope="col" className="weact-grid__selection"><label><input type="checkbox" aria-label="현재 페이지 모두 선택" aria-describedby={selectionScopeId} disabled={locked || eligible.size === 0} checked={eligible.size > 0 && selectedIds.length === eligible.size} ref={input => {if(input) input.indeterminate = selectedIds.length > 0 && selectedIds.length < eligible.size;}} onChange={event => {if(!locked) setSelection({key:selectionKey,ids:event.target.checked ? [...eligible.keys()] : []});}}/></label></th> : null}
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
                    {showBulk ? <td className="weact-grid__selection"><label><input type="checkbox" aria-label={row.original.title+' 선택'} disabled={locked || !eligible.has(row.original.id)} checked={selectedIds.includes(row.original.id)} onChange={event => choose(row.original.id,event.target.checked)}/></label></td> : null}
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
        </>
      ) : null}
      {!loading && !error && result ? (
          <div className="weact-grid__pager">
            <span>
              전체 {total}건 · {page}페이지
            </span>
            <GridPageJump page={page} maxPage={maxJumpPage} scope={pageFrameProof}
              disabled={locked||filterComposing||!resource.operations.view}
              onPageChange={requested=>{
                if(latestPageFrame.current!==pageFrame||locked||loading||error||queryComposing.current||!resource.operations.view
                  ||JSON.stringify([resource,filters,result,loading,error,locked])!==pageFrameProof)return;
                onPageChange(requested);
              }}/>
            <div className="weact-grid__pager-actions">
              <button
                type="button"
                className="weact-workspace__btn"
                disabled={locked || !hasPrev}
                onClick={() => onPageChange(page - 1)}
              >
                이전 페이지
              </button>
              <button
                type="button"
                className="weact-workspace__btn"
                disabled={locked || !hasNext}
                onClick={() => onPageChange(page + 1)}
              >
                다음 페이지
              </button>
            </div>
          </div>
      ) : null}
      </div>
      {activeConfirmation ? <div className="weact-grid__bulk-backdrop"><div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={dialogTitleId} className="weact-grid__bulk-dialog" onKeyDown={event => {
        if(event.key === 'Escape') {event.preventDefault();cancel();}
        if(event.key === 'Tab') {
          const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
          if(buttons?.length) {const first = buttons[0],last = buttons[buttons.length-1];if(event.shiftKey && document.activeElement === first) {event.preventDefault();last?.focus();}else if(!event.shiftKey && document.activeElement === last) {event.preventDefault();first?.focus();}}
        }
      }}>
        <h2 id={dialogTitleId}>{activeConfirmation.targets.length}개 {activeConfirmation.intent === 'publish' ? '공개' : '숨김'} 확인</h2>
        <p>{activeConfirmation.intent === 'publish' ? '선택한 초안을 공개합니다. 각 글의 현재 권한을 확인한 뒤 순서대로 처리합니다.' : '선택한 공개 글을 비공개로 전환합니다. 공개 목록에서 숨겨지며, 글의 내용은 보존됩니다.'}</p>
        <p>현재 페이지에서 선택한 글만 처리합니다. 일부 글은 권한이나 변경 사항에 따라 처리되지 않을 수 있습니다.</p>
        <ul>{activeConfirmation.targets.map(row => <li key={row.id}><span>{row.title}</span><code>{row.id}</code></li>)}</ul>
        <div className="weact-grid__bulk-actions"><button type="button" className="weact-workspace__btn" onClick={cancel}>취소</button><button ref={confirmButton} type="button" className="weact-workspace__btn weact-workspace__btn--primary" disabled={bulkBusy} onClick={execute}>확인하고 실행</button></div>
      </div></div> : null}
    </div>
  );
}
