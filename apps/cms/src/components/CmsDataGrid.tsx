'use client';

import {flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState} from '@tanstack/react-table';
import type {HTMLAttributes} from 'react';
import './cms-data-grid.css';

/** Renders the supplied server page without applying a second sort or pagination. */
export function CmsDataGrid<T>({data, columns, getRowId, label, emptyMessage, rowAttributes, meta, serverSort, filterCell}: {
  serverSort?: {value:string;keys:Record<string,{asc:string;desc:string}>;onChange:(value:string)=>void};
  meta?: Record<string, unknown>;
  data: T[];
  columns: ColumnDef<T>[];
  getRowId: (row: T) => string;
  label: string;
  emptyMessage: string;
  rowAttributes?: (row: T) => HTMLAttributes<HTMLTableRowElement> & {[key: `data-${string}`]: string};
  filterCell?: (column: {id: string; header: unknown}) => React.ReactNode;
}) {
  const active=serverSort&&Object.entries(serverSort.keys).find(([,values])=>values.asc===serverSort.value||values.desc===serverSort.value);
  const sorting:SortingState=active?[{id:active[0],desc:active[1].desc===serverSort!.value}]:[];
  const table = useReactTable({data, columns:columns.map(column=>({...column,enableSorting:!!serverSort?.keys[column.id??('accessorKey' in column?String(column.accessorKey):'')]})), meta,
    state:{sorting},sortDescFirst:false,enableSortingRemoval:false,onSortingChange:next=>{const value=typeof next==='function'?next(sorting):next;const order=value[0],key=order&&serverSort?.keys[order.id];if(key)serverSort?.onChange(order.desc?key.desc:key.asc);}, getRowId, getCoreRowModel: getCoreRowModel(), manualPagination: true, manualSorting: true, manualFiltering: true});
  return <div className="cms-data-grid" role="region" aria-label={label + ' 표'} tabIndex={0}>
    <table className="cms-data-grid__table" aria-label={label}>
      <thead>
        {table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} data-column={header.column.id} scope="col" colSpan={header.colSpan} aria-sort={header.column.getIsSorted()==='asc'?'ascending':header.column.getIsSorted()==='desc'?'descending':undefined}>{header.isPlaceholder ? null : header.column.getCanSort()?<button type="button" className="cms-data-grid__sort" title={header.column.getIsSorted()==='asc'?'오름차순: 작은 값·오래된 날짜 먼저. 클릭하면 내림차순':header.column.getIsSorted()==='desc'?'내림차순: 큰 값·최신 날짜 먼저. 클릭하면 오름차순':'클릭하면 오름차순으로 정렬'} onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header,header.getContext())}<span aria-hidden="true">{header.column.getIsSorted()==='asc'?'↑':header.column.getIsSorted()==='desc'?'↓':'↕'}</span></button>:flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}
        {filterCell && <tr className="cms-data-grid__filter-row">{table.getVisibleLeafColumns().map(col => <th key={col.id} data-column={col.id} className="cms-data-grid__filter-cell" scope="col">{filterCell({id: col.id, header: col.columnDef.header})}</th>)}</tr>}
      </thead>
      <tbody>{table.getRowModel().rows.map(row => <tr key={row.id} {...rowAttributes?.(row.original)}>{row.getVisibleCells().map(cell => <td key={cell.id} data-column={cell.column.id} data-label={typeof cell.column.columnDef.header==='string'?cell.column.columnDef.header:cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}
        {data.length === 0 && <tr className="cms-data-grid__empty"><td colSpan={table.getVisibleLeafColumns().length}><p role="status">{emptyMessage}</p></td></tr>}
      </tbody>
    </table>
  </div>;
}
