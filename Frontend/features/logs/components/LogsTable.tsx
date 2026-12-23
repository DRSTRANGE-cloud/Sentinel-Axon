"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { LogRecord } from "@/features/logs";
import { ipDisplay, shortUserId } from "@/features/logs/format";
import type { IncidentSummary } from "@/features/incidents/api";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface LogsTableProps {
  logs: LogRecord[];
  isLoading: boolean;
  isFetching?: boolean;
  selectedId?: string | null;
  openBySubject?: Map<string, IncidentSummary>;
  onSelect: (log: LogRecord) => void;
  onFilterUser?: (userId: string) => void;
  onFilterIp?: (ip: string) => void;
  onFilterEvent?: (eventType: string) => void;
}

export function LogsTable({
  logs,
  isLoading,
  isFetching = false,
  selectedId = null,
  openBySubject,
  onSelect,
  onFilterUser,
  onFilterIp,
  onFilterEvent,
}: LogsTableProps) {
  if (isLoading) {
    return (
      <div className="pane overflow-hidden">
        <TableStatusBar isFetching={isFetching} />
        <div className="p-4">
          <Skeleton rows={6} />
        </div>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="pane overflow-hidden">
        <TableStatusBar isFetching={isFetching} />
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
      <TableStatusBar isFetching={isFetching} />
      <div className={`scroll-shadow-x overflow-x-auto transition-opacity ${isFetching ? "opacity-80" : "opacity-100"}`}>
        <table className="min-w-[1140px] w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[12.5rem]" />
            <col className="w-[6.5rem]" />
            <col className="w-[11.5rem]" />
            <col className="w-[10.5rem]" />
            <col />
            <col className="w-[9.5rem]" />
            <col className="w-[9.5rem]" />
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
              const formattedIp = ipDisplay(log.ip);
              const matchedIncident =
                (log.userId ? openBySubject?.get(log.userId) : undefined) ??
                (log.ip ? openBySubject?.get(log.ip) : undefined);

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
                  <td
                    className="min-w-0 px-3 py-2.5"
                    onClick={
                      log.userId && onFilterUser
                        ? (event) => {
                            event.stopPropagation();
                            onFilterUser(log.userId!);
                          }
                        : undefined
                    }
                  >
                    <div
                      className={`truncate text-xs font-semibold text-foreground ${
                        log.userId && onFilterUser ? "cursor-pointer hover:underline" : ""
                      }`}
                      title={log.userId && onFilterUser ? `Filter by user ${log.userLabel}` : log.userLabel}
                    >
                      {log.userLabel}
                    </div>
                    {shortId && shortId !== log.userLabel ? (
                      <div className="truncate font-mono text-[10px] text-text-muted" title={log.userId ?? ""}>
                        {shortId}
                      </div>
                    ) : null}
                  </td>
                  <td
                    className="truncate px-3 py-2.5 font-sans text-[11px] font-medium text-accent"
                    title={onFilterEvent ? `Filter by event ${log.eventType}` : log.eventType}
                    onClick={
                      onFilterEvent
                        ? (event) => {
                            event.stopPropagation();
                            onFilterEvent(log.eventType);
                          }
                        : undefined
                    }
                  >
                    <span className={onFilterEvent ? "cursor-pointer hover:underline" : ""}>
                      {log.event}
                    </span>
                  </td>
                  <td className="min-w-0 px-3 py-2.5 text-xs text-foreground">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate" title={log.sentence}>{log.sentence}</span>
                      {matchedIncident ? (
                        <Link
                          href={`/incidents/${matchedIncident.id}`}
                          onClick={(event) => event.stopPropagation()}
                          title={`Subject match: open incident "${matchedIncident.title}" (matched by user ID or IP)`}
                          className="shrink-0 rounded-sm border border-severity-critical/60 bg-severity-critical/10 px-1.5 py-0.5 font-sans text-[9px] font-bold uppercase tracking-wider text-severity-critical hover:border-severity-critical"
                        >
                          Incident
                        </Link>
                      ) : null}
                    </div>
                  </td>
                  <td className="truncate px-3 py-2.5 text-xs text-text-muted" title={log.applicationId}>
                    {log.applicationName}
                  </td>
                  <td
                    className="truncate px-3 py-2.5 font-mono text-[11px] text-text-muted"
                    title={formattedIp.note ?? (log.ip ? `Filter by IP ${log.ip}` : "")}
                    onClick={
                      log.ip && onFilterIp
                        ? (event) => {
                            event.stopPropagation();
                            onFilterIp(log.ip!);
                          }
                        : undefined
                    }
                  >
                    <span
                      className={`${formattedIp.note ? "italic text-text-muted/80" : ""} ${
                        log.ip && onFilterIp ? "cursor-pointer hover:underline" : ""
                      }`}
                    >
                      {formattedIp.text}
                    </span>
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

function TableStatusBar({ isFetching }: { isFetching?: boolean }) {
  return (
    <div className="pane-header flex items-center justify-between gap-3 px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 whitespace-nowrap font-sans text-[10px] font-bold uppercase tracking-wider text-accent">
          Event Stream
        </span>
        <span className="truncate font-mono text-[10px] text-text-muted">
          IST · newest first · click user/event/IP to filter
        </span>
        {isFetching ? (
          <span className="inline-flex items-center gap-1 font-sans text-[10px] text-accent">
            <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            Loading page…
          </span>
        ) : null}
      </div>
      <span className="hidden shrink-0 font-sans text-[10px] text-text-muted sm:inline">Click row for details</span>
    </div>
  );
}
