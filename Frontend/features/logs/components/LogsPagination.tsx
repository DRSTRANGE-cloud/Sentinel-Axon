"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

interface LogsPaginationProps {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  isFetching?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100];

export function LogsPagination({
  page,
  pageCount,
  total,
  pageSize,
  isFetching = false,
  onPageChange,
  onPageSizeChange,
}: LogsPaginationProps) {
  const safePageCount = Math.max(pageCount, 1);
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className="pane flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
        <p>
          Showing <span className="font-mono text-foreground">{start}–{end}</span> of{" "}
          <span className="font-mono text-foreground">{total}</span> matching events
        </p>
        {isFetching ? (
          <span className="inline-flex items-center gap-1.5 text-accent">
            <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            Updating…
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {onPageSizeChange ? (
          <label className="flex items-center gap-1.5 text-[11px] text-text-muted">
            <span>Rows</span>
            <select
              aria-label="Events per page"
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              className="min-h-[40px] border border-border bg-background px-1.5 font-mono text-[11px] text-foreground focus:border-accent focus:outline-none sm:min-h-0 sm:h-7"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="inline-flex items-center border border-border bg-background">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="inline-flex min-h-[40px] items-center gap-1 border-r border-border px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:text-text-muted disabled:opacity-50 sm:min-h-0 sm:h-7"
            aria-label="Previous logs page"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <span className="px-3 font-mono text-[11px] text-foreground whitespace-nowrap">
            Page {page} of {safePageCount}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= safePageCount || total === 0}
            className="inline-flex min-h-[40px] items-center gap-1 border-l border-border px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:text-text-muted disabled:opacity-50 sm:min-h-0 sm:h-7"
            aria-label="Next logs page"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
