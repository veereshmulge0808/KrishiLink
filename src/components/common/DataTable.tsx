import React, { useState, useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { useSay } from '../../i18n/say';
import { Button } from '../ui/button';
import { TableSkeleton } from './Skeletons';
import { EmptyState } from './EmptyState';

export interface Column<T> {
  header: string;
  accessorKey?: keyof T;
  cell?: (row: T) => React.ReactNode;
  sortable?: boolean;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  searchPlaceholder?: string;
  searchKey?: keyof T;
  searchText?: (row: T) => string; // when one column is not enough
  isLoading?: boolean;
  filename?: string;
  pageSize?: number;
  className?: string;
}

/** A table on wide screens. On phones each row is a card with the column names beside the values. */
export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  searchPlaceholder,
  searchKey,
  searchText,
  isLoading = false,
  filename = 'export.csv',
  pageSize = 10,
  className = '',
}: DataTableProps<T>) {
  const say = useSay();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<keyof T | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  // Filter
  const filteredData = useMemo(() => {
    if (!search) return data;
    const q = search.toLowerCase();
    return data.filter((item) => (searchText ? searchText(item) : String((searchKey && item[searchKey]) || '')).toLowerCase().includes(q));
  }, [data, search, searchKey, searchText]);

  // Sort
  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData;
    return [...filteredData].sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredData, sortKey, sortOrder]);

  // Paginate
  const totalPages = Math.ceil(sortedData.length / pageSize) || 1;
  const currentPage = Math.min(page, totalPages); // the list can become shorter than the page that is open
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, currentPage, pageSize]);

  const handleSort = (key?: keyof T) => {
    if (!key) return;
    if (sortKey === key) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  const handleExportCsv = () => {
    const exported = columns.filter((c) => c.accessorKey);
    // A leading quote stops spreadsheets from running typed-in text as a formula
    const quote = (value: unknown) => `"${String(value ?? '').replace(/^(?=[=+\-@\t\r])(?![+-]?[\d.]+$)/, "'").replace(/"/g, '""')}"`;
    const lines = [exported.map((c) => quote(c.header)), ...sortedData.map((row) => exported.map((c) => quote(row[c.accessorKey!])))];
    // The first character tells spreadsheets that the file is UTF-8, which Kannada names need
    const file = new Blob(['\ufeff' + lines.map((line) => line.join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (isLoading) {
    return <TableSkeleton rows={pageSize} />;
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Table Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        {(searchKey || searchText) && (
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder ?? say('Search...')}
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-4 py-2 text-sm text-slate-900 outline-none focus:border-primary dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            />
          </div>
        )}

        <Button
          size="sm"
          variant="outline"
          onClick={handleExportCsv}
          disabled={sortedData.length === 0}
          className="ml-auto text-xs font-bold flex items-center gap-1.5"
        >
          <Download className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
          <span>{say('Export CSV')}</span>
        </Button>
      </div>

      {/* Table view */}
      {paginatedData.length === 0 ? (
        <EmptyState title={search ? say('Nothing matches your search') : say('Nothing here yet')} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-sm max-md:block">
            <thead className="max-md:block">
              <tr className="max-md:flex max-md:flex-wrap max-md:gap-x-1 max-md:px-1.5 border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-400">
                {columns.map((col, idx) => {
                  if (!col.sortable) return <th key={idx} className="p-3.5 max-lg:px-2 max-md:hidden">{col.header}</th>;
                  const sorted = sortKey === col.accessorKey;
                  const Arrow = !sorted ? ArrowUpDown : sortOrder === 'asc' ? ArrowUp : ArrowDown;
                  return (
                    <th key={idx} aria-sort={!sorted ? 'none' : sortOrder === 'asc' ? 'ascending' : 'descending'} className="p-0">
                      <button type="button" onClick={() => handleSort(col.accessorKey)} className={`flex w-full items-center gap-1 p-3.5 text-left max-lg:px-2 max-md:p-2.5 hover:text-slate-900 dark:hover:text-white ${sorted ? 'text-slate-900 dark:text-white' : ''}`}>
                        {col.header}
                        <Arrow className={`h-3 w-3 shrink-0 ${sorted ? '' : 'text-slate-400'}`} />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="max-md:block divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedData.map((row, rIdx) => (
                <tr key={rIdx} className="max-md:block max-md:px-4 max-md:py-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/60">
                  {columns.map((col, cIdx) => (
                    <td
                      key={cIdx}
                      data-label={cIdx > 0 ? col.header : undefined}
                      className="p-3.5 max-lg:px-2 font-medium text-slate-800 dark:text-slate-200 max-md:flex max-md:items-start max-md:justify-between max-md:gap-4 max-md:px-0 max-md:py-1.5 max-md:text-right max-md:first:text-left max-md:data-[label]:before:shrink-0 max-md:data-[label]:before:font-normal max-md:data-[label]:before:text-slate-600 max-md:data-[label]:before:content-[attr(data-label)] dark:max-md:data-[label]:before:text-slate-300"
                    >
                      <div>{col.cell ? col.cell(row) : col.accessorKey ? String(row[col.accessorKey] ?? '-') : '-'}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          {/* Pagination Footer */}
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 dark:border-slate-800 text-xs text-slate-500">
            <span>
              {say('Showing {shown} of {total}', { shown: paginatedData.length, total: sortedData.length })}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                aria-label={say('Previous page')}
                className="h-8 w-8 p-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {currentPage} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage >= totalPages}
                onClick={() => setPage(currentPage + 1)}
                aria-label={say('Next page')}
                className="h-8 w-8 p-0"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
