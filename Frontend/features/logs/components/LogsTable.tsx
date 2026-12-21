"use client";

import { Loader2 } from "lucide-react";
import type { LogRecord } from "@/features/logs";
import { shortUserId } from "@/features/logs/format";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface LogsTableProps {
  logs: LogRecord[];
  isLoading: boolean;
  isFetching?: boolean;
  selectedId?: string | null;
  onSelect: (log: LogRecord) => void;
  matchHint?: string | null;
}

export function LogsTable({
  logs,
  isLoading,
  isFetching = false,
  selectedId = null,
  onSelect,
  matchHint,
}: LogsTableProps) {
  if (isLoading) {
    return (
      <div className="pane overflow-hidden">
        <TableStatusBar matchHint={matchHint} isFetching={isFetching} />
        <div className="p-4">
          <Skeleton rows={6} />
        </div>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="pane overflow-hidden">
        <TableStatusBar matchHint={matchHint} isFetching={isFetching} />
        <div className="p-4">
          <EmptyState
            title="No logs match the current filters"
            description="Adjust search or filters to inspect available telemetry."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="pane overflow-hidden">
      <TableStatusBar matchHint={matchHint} isFetching={isFetching} />
      <div className={`overflow-x-auto transition-opacity ${isFetching ? "opacity-80" : "opacity-100"}`}>
        <table className="min-w-[1120px] w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[12.5rem]" />
            <col className="w-[6.5rem]" />
            <col className="w-[11rem]" />
            <col className="w-[10.5rem]" />
            <col />
            <col className="w-[10rem]" />
            <col className="w-[8.5rem]" />
          </colgroup>
          <thead className="border-y border-border bg-[#0f1318]">
            <tr>
              {["TIME", "LEVEL", "USER", "EVENT", "DETAILS", "APPLICATION", "IP"].map((label) => (
                <th
                  key={label}
                  className="px-3 py-2.5 font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#252b32]">
            {logs.map((log) => {
              const shortId = shortUserId(log.userId);
              const isSelected = selectedId === log.id;
              return (
                <tr
                  key={log.id}
                  tabIndex={0}
                  aria-selected={isSelected}
                  onClick={() => onSelect(log)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(log);
                    }
                  }}
                  className={`cursor-pointer align-middle transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2ac4c0] ${
                    isSelected
                      ? "bg-accent/10 hover:bg-accent/15"
                      : "bg-surface hover:bg-surface-raised"
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-text-muted">
                    {log.timestamp}
                  </td>
                  <td className="px-3 py-2.5">
                    <SeverityBadge severity={log.level} />
                  </td>
                  <td className="min-w-0 px-3 py-2.5">
                    <div className="truncate text-xs font-semibold text-foreground" title={log.userLabel}>
                      {log.userLabel}
                    </div>
                    {shortId && shortId !== log.userLabel ? (
                      <div className="truncate font-mono text-[10px] text-text-muted" title={log.userId ?? ""}>
                        {shortId}
                      </div>
                    ) : null}
                  </td>
                  <td className="truncate px-3 py-2.5 font-sans text-[11px] font-medium text-accent" title={log.eventType}>
                    {log.event}
                  </td>
                  <td className="truncate px-3 py-2.5 text-xs text-foreground" title={log.sentence}>
                    {log.sentence}
                  </td>
                  <td className="truncate px-3 py-2.5 text-xs text-text-muted" title={log.applicationId}>
                    {log.applicationName}
                  </td>
                  <td className="truncate px-3 py-2.5 font-mono text-[11px] text-text-muted" title={log.ip ?? ""}>
                    {log.ip ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TableStatusBar({ matchHint, isFetching }: { matchHint?: string | null; isFetching?: boolean }) {
  return (
    <div className="pane-header flex items-center justify-between gap-3 px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-accent">
          Event Stream
        </span>
        <span className="truncate font-mono text-[10px] text-text-muted">
          IST · newest first
        </span>
        {matchHint ? (
          <span className="font-sans text-[10px] font-semibold text-severity-medium">
            {matchHint}
          </span>
        ) : null}
        {isFetching ? (
          <span className="inline-flex items-center gap-1 font-sans text-[10px] text-accent">
            <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            Loading page…
          </span>
        ) : null}
      </div>
      <span className="shrink-0 font-sans text-[10px] text-text-muted">Click row for details</span>
    </div>
  );
}
