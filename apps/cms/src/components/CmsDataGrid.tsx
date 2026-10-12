'use client';

import {flexRender, getCoreRowModel, useReactTable, type ColumnDef} from '@tanstack/react-table';
import type {HTMLAttributes} from 'react';
import './cms-data-grid.css';

/** Renders the supplied server page without applying a second sort or pagination. */
export function CmsDataGrid<T>({data, columns, getRowId, label, emptyMessage, rowAttributes, meta}: {
  meta?: Record<string, unknown>;
  data: T[];
  columns: ColumnDef<T>[];
  getRowId: (row: T) => string;
  label: string;
  emptyMessage: string;
  rowAttributes?: (row: T) => HTMLAttributes<HTMLTableRowElement> & {[key: `data-${string}`]: string};
}) {
  const table = useReactTable({data, columns, meta, getRowId, getCoreRowModel: getCoreRowModel(), manualPagination: true, manualSorting: true, manualFiltering: true});
  return <div className="cms-data-grid" role="region" aria-label={label + ' 표'} tabIndex={0}>
    <table className="cms-data-grid__table" aria-label={label}>
      <thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th key={header.id} scope="col" colSpan={header.colSpan}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead>
      <tbody>{table.getRowModel().rows.map(row => <tr key={row.id} {...rowAttributes?.(row.original)}>{row.getVisibleCells().map(cell => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}
        {data.length === 0 && <tr className="cms-data-grid__empty"><td colSpan={table.getVisibleLeafColumns().length}><p role="status">{emptyMessage}</p></td></tr>}
      </tbody>
    </table>
  </div>;
}
