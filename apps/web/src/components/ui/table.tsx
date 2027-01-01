"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PageMeta } from "@/lib/api/client";

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode;
  className?: string;
  headerClassName?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  loading?: boolean;
  emptyMessage?: string;
  emptyDescription?: string;
  getRowKey?: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  footer?: React.ReactNode;
}

export function DataTable<T extends Record<string, any>>({
  columns,
  rows,
  loading,
  emptyMessage = "Nothing here yet",
  emptyDescription,
  getRowKey,
  onRowClick,
  footer,
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className="space-y-2 p-4">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-4">
            {columns.map((column) => (
              <Skeleton key={column.key} className="h-5 flex-1" />
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (!rows || rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 px-6 py-12 text-center">
        <Inbox className="mb-2 h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">{emptyMessage}</p>
        {emptyDescription ? <p className="max-w-sm text-sm text-muted-foreground">{emptyDescription}</p> : null}
        {footer}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full caption-bottom text-sm">
        <thead>
          <tr className="border-b">
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(
                  "h-10 whitespace-nowrap px-4 text-left align-middle text-xs font-semibold uppercase tracking-wide text-muted-foreground",
                  column.headerClassName,
                )}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={getRowKey ? getRowKey(row, index) : (row.id ?? index)}
              className={cn(
                "border-b transition-colors hover:bg-muted/50",
                onRowClick &&
                  "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              )}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={
                onRowClick
                  ? (event) => {
                      const target = event.target;
                      if (
                        target instanceof Element &&
                        target.closest("a, button, input, select, textarea, [role='button']")
                      ) {
                        return;
                      }
                      onRowClick(row);
                    }
                  : undefined
              }
              onKeyDown={
                onRowClick
                  ? (event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
            >
              {columns.map((column) => (
                <td key={column.key} className={cn("px-4 py-3 align-middle", column.className)}>
                  {column.render ? column.render(row) : (row[column.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface PaginationProps {
  meta?: PageMeta;
  page: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ meta, page, onPageChange }: PaginationProps) {
  if (!meta || meta.total === 0) return null;
  const totalPages = Math.max(1, meta.totalPages);
  return (
    <div className="flex flex-col gap-2 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <div>
        Page {meta.page} of {totalPages} · {meta.total} total
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>
          <ChevronLeft className="h-4 w-4" />
          Previous
        </Button>
        <Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}>
          Next
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

interface SimpleTableProps {
  columns: Column<any>[];
  rows: Record<string, any>[] | undefined;
  loading?: boolean;
  emptyMessage?: string;
}

export function SimpleTable({ columns, rows, loading, emptyMessage }: SimpleTableProps) {
  return (
    <div className="rounded-lg border bg-card">
      <DataTable columns={columns} rows={rows} loading={loading} emptyMessage={emptyMessage} />
    </div>
  );
}
