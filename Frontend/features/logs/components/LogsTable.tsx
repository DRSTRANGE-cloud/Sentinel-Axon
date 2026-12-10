"use client";

import type { LogRecord } from "@/features/logs";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface LogsTableProps {
  logs: LogRecord[];
  isLoading: boolean;
  onSelect: (log: LogRecord) => void;
}

export function LogsTable({ logs, isLoading, onSelect }: LogsTableProps) {
  if (isLoading) {
    return (
      <div className="border border-border bg-surface p-4"><TableStatusBar /><Skeleton rows={6} /></div>
    );
  }

  if (logs.length === 0) {
    return (
      <EmptyState title="No logs match the current filters" description="Adjust search or filters to inspect available telemetry." />
    );
  }

  return (
    <div className="pane overflow-hidden">
      <TableStatusBar />
      <div className="overflow-x-auto">
        <table className="min-w-[1040px] w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[11rem]" />
            <col className="w-[6rem]" />
            <col className="w-[12rem]" />
            <col className="w-[13rem]" />
            <col className="w-[12rem]" />
            <col />
          </colgroup>
          <thead className="bg-[#0f1318] border-y border-border">
            <tr>
              {["TIMESTAMP", "LEVEL", "SOURCE", "APPLICATION", "EVENT", "MESSAGE"].map((label) => (
                <th
                  key={label}
                  className="px-4 py-2.5 font-sans text-[10px] font-bold tracking-wider text-text-muted"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2a2f35]">
            {logs.map((log) => (
              <tr
                key={log.id}
                tabIndex={0}
                onClick={() => onSelect(log)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(log);
                  }
                }}
                className="cursor-pointer bg-surface hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2ac4c0]"
              >
                <td className="px-4 py-3 font-mono text-[11px] text-foreground whitespace-nowrap">
                  {log.timestamp}
                </td>
                <td className="px-4 py-3">
                  <SeverityBadge severity={log.level} />
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-accent truncate" title={log.source}>
                  {log.source}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-foreground truncate" title={log.application}>
                  {log.application}
                </td>
                <td className="px-4 py-3 font-sans text-[11px] text-severity-low truncate" title={log.event}>
                  {log.event}
                </td>
                <td className="px-4 py-3 text-xs text-foreground truncate" title={log.message}>
                  {log.message}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TableStatusBar() {
  return (
    <div className="pane-header px-4 py-2.5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-sans text-[10px] font-bold tracking-wider text-accent">
          EVENT STREAM
        </span>
        <span className="font-sans text-[10px] text-text-muted truncate">
          backend:/v1/events timezone:IST
        </span>
      </div>
      <span className="font-sans text-[10px] text-text-muted shrink-0">CLICK ROW FOR DETAILS</span>
    </div>
  );
}

