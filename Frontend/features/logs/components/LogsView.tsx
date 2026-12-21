"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, History, Loader2, X } from "lucide-react";
import {
  LogDetailsDrawer,
  LogsFilters,
  LogsHeader,
  LogsPagination,
  LogsTable,
} from "@/features/logs/components";
import {
  defaultLogFilters,
  filterLogs,
  getFilterOptions,
  type LogFilters,
  type LogRecord,
} from "@/features/logs";
import { copyText, fetchAllMatchingLogs, formatLogLine } from "@/features/logs/copy";
import { deriveLevel, describeEvent, userLabel } from "@/features/logs/format";
import { useEventLogs } from "@/features/logs/hooks";
import { fetchEntityTimeline } from "@/features/forensics/api";
import type { ForensicEvent } from "@/features/forensics/types";
import { useApplications, resolveAppName } from "@/features/applications/hooks";
import { ErrorState } from "@/components/ui/ErrorState";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface ActivityScope {
  entityType: "user_identifier" | "ip_address";
  value: string;
  label: string;
}

const ACTIVITY_PAGE_SIZE = 15;

function UserActivityPanel({
  scope,
  appNames,
  onClose,
}: {
  scope: ActivityScope;
  appNames: Map<string, string>;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const ticketRef = useRef(0);

  useEffect(() => {
    const ticket = ++ticketRef.current;
    let active = true;
    const offset = (page - 1) * ACTIVITY_PAGE_SIZE;
    fetchEntityTimeline(scope.entityType, scope.value, {
      limit: ACTIVITY_PAGE_SIZE,
      offset,
      order: "desc",
    })
      .then((result) => {
        if (!active || ticket !== ticketRef.current) return;
        setEvents(result.events);
        setTotal(result.total);
        setError("");
      })
      .catch((reason: unknown) => {
        if (!active || ticket !== ticketRef.current) return;
        setError(reason instanceof Error ? reason.message : "Unable to load activity.");
      })
      .finally(() => {
        if (active && ticket === ticketRef.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope.entityType, scope.value, page]);

  const pageCount = Math.max(1, Math.ceil(total / ACTIVITY_PAGE_SIZE));

  return (
    <section className="pane overflow-hidden" aria-label="User activity panel">
      <div className="pane-header flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <History className="h-4 w-4 shrink-0 text-accent" />
          <h2 className="text-sm font-semibold text-foreground">
            {scope.entityType === "user_identifier" ? "User activity" : "IP activity"}: {scope.label}
          </h2>
          {scope.label !== scope.value ? (
            <span className="truncate border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
              {scope.value}
            </span>
          ) : null}
          <span className="font-mono text-[11px] text-text-muted">{total} event(s)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-accent" />
          Back to event stream
          <X className="h-3.5 w-3.5 text-text-muted" />
        </button>
      </div>

      {error ? (
        <div className="p-3 text-xs text-severity-high">{error}</div>
      ) : loading && events.length === 0 ? (
        <div className="flex items-center gap-2 p-4 text-xs text-text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent motion-reduce:animate-none" />
          Loading activity…
        </div>
      ) : events.length === 0 ? (
        <p className="p-4 text-xs text-text-muted">No activity recorded for this {scope.entityType === "user_identifier" ? "user" : "IP address"}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-[780px] w-full border-collapse text-left text-xs">
            <thead className="border-b border-border bg-[#0f1318] text-[10px] font-bold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-3 py-2">Time (IST)</th>
                <th className="px-3 py-2">Level</th>
                <th className="px-3 py-2">Activity</th>
                <th className="px-3 py-2">Application</th>
                <th className="px-3 py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252b32]">
              {events.map((ev) => {
                const like = {
                  event_type: ev.eventType,
                  user_identifier: ev.userIdentifier,
                  ip_address: ev.ipAddress,
                  device_name: ev.deviceName,
                  location: ev.location,
                  risk_points: ev.riskPoints,
                  event_metadata: ev.metadata,
                };
                const desc = describeEvent(like);
                const level = deriveLevel(like);
                return (
                  <tr key={ev.id} className="align-middle hover:bg-surface-raised">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-text-muted">
                      {ev.timestamp}
                    </td>
                    <td className="px-3 py-2">
                      <SeverityBadge severity={level} />
                    </td>
                    <td className="px-3 py-2 text-foreground">{desc.sentence}</td>
                    <td className="px-3 py-2 text-text-muted">{resolveAppName(ev.application, appNames)}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-text-muted">{ev.ipAddress ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > ACTIVITY_PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-raised/30 px-4 py-2 text-[11px] text-text-muted">
          <span>
            Showing {(page - 1) * ACTIVITY_PAGE_SIZE + 1}–{Math.min(page * ACTIVITY_PAGE_SIZE, total)} of {total}
          </span>
          <div className="inline-flex items-center border border-border bg-background">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => {
                setLoading(true);
                setPage((current) => Math.max(1, current - 1));
              }}
              className="inline-flex h-6 items-center gap-1 border-r border-border px-2 text-[11px] text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3 w-3" />
              Prev
            </button>
            <span className="px-2.5 font-mono text-[11px] text-foreground">
              {page} / {pageCount}
            </span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => {
                setLoading(true);
                setPage((current) => Math.min(pageCount, current + 1));
              }}
              className="inline-flex h-6 items-center gap-1 border-l border-border px-2 text-[11px] text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default function LogsPage() {
  const [filters, setFilters] = useState<LogFilters>(defaultLogFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selectedLog, setSelectedLog] = useState<LogRecord | null>(null);
  const [activityScope, setActivityScope] = useState<ActivityScope | null>(null);
  const [copied, setCopied] = useState(false);
  const [copying, setCopying] = useState<"text" | "json" | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [seenEvents, setSeenEvents] = useState<Array<{ value: string; label: string }>>([]);
  const [seenUsers, setSeenUsers] = useState<Array<{ value: string; label: string }>>([]);

  const { applications: registeredApps, appNames } = useApplications();

  const { logs, total, isLoading, isRefreshing, error, lastUpdated, refresh, setError } = useEventLogs(
    page,
    pageSize,
    filters.event === "ALL" ? undefined : filters.event,
    filters.application === "ALL" ? undefined : filters.application,
    filters.user === "ALL" ? undefined : filters.user,
    appNames
  );

  // Re-resolve application names if /v1/applications arrived after initial logs fetch.
  const enrichedLogs = useMemo(
    () =>
      logs.map((record) => {
        if (!record.applicationId) return record;
        const resolved = resolveAppName(record.applicationId, appNames);
        if (resolved === record.applicationName) return record;
        return { ...record, applicationName: resolved, application: resolved };
      }),
    [logs, appNames]
  );

  const currentOptions = useMemo(() => getFilterOptions(enrichedLogs), [enrichedLogs]);

  const applications = useMemo(() => {
    const merged = new Map<string, string>();
    for (const app of registeredApps) merged.set(app.id, app.name);
    for (const item of currentOptions.applications) {
      if (!merged.has(item.value)) merged.set(item.value, item.label);
    }
    return Array.from(merged.entries())
      .sort(([, a], [, b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label }));
  }, [registeredApps, currentOptions.applications]);

  const events = useMemo(() => {
    const merged = new Map<string, string>();
    for (const item of seenEvents) merged.set(item.value, item.label);
    for (const item of currentOptions.events) merged.set(item.value, item.label);
    return Array.from(merged.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label }));
  }, [seenEvents, currentOptions.events]);

  const users = useMemo(() => {
    const merged = new Map<string, string>();
    for (const item of seenUsers) merged.set(item.value, item.label);
    for (const item of currentOptions.users) merged.set(item.value, item.label);
    return Array.from(merged.entries())
      .sort(([, a], [, b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label }));
  }, [seenUsers, currentOptions.users]);

  const filteredLogs = useMemo(() => filterLogs(enrichedLogs, filters), [enrichedLogs, filters]);
  const pageCount = Math.ceil(total / pageSize);
  const safePage = pageCount > 0 ? Math.min(page, pageCount) : 1;

  const clientFilterActive = Boolean(filters.search.trim()) || filters.level !== "ALL";
  const matchHint = clientFilterActive ? `${filteredLogs.length} matches on this page` : null;

  const updateFilters = (nextFilters: LogFilters) => {
    setSeenEvents(events);
    setSeenUsers(users);
    if (nextFilters.user !== filters.user && activityScope?.entityType === "user_identifier") {
      if (nextFilters.user === "ALL") {
        setActivityScope(null);
      } else {
        const nextLabel =
          users.find((u) => u.value === nextFilters.user)?.label ??
          userLabel({ user_identifier: nextFilters.user });
        setActivityScope({ entityType: "user_identifier", value: nextFilters.user, label: nextLabel });
      }
    }
    setFilters(nextFilters);
    setPage(1);
    setError(null);
  };

  const openUserActivityFromFilter = () => {
    if (filters.user === "ALL") return;
    const matchedLabel =
      users.find((u) => u.value === filters.user)?.label ??
      userLabel({ user_identifier: filters.user });
    setActivityScope({ entityType: "user_identifier", value: filters.user, label: matchedLabel });
  };

  const openActivityFromDrawer = (
    entityType: "user_identifier" | "ip_address",
    value: string,
    label: string
  ) => {
    setSelectedLog(null);
    setCopied(false);
    setActivityScope({ entityType, value, label });
  };

  const showCopyMessage = (message: string) => {
    setCopyMessage(message);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopyMessage(null), 2000);
  };

  const handleCopyAll = async (mode: "text" | "json") => {
    setCopying(mode);
    try {
      const { logs: allLogs, totalMatching, truncated } = await fetchAllMatchingLogs({
        filters,
        appNames,
      });
      const content =
        mode === "text"
          ? allLogs.map(formatLogLine).join("\n")
          : JSON.stringify(allLogs.map((item) => item.raw), null, 2);
      await copyText(content);
      showCopyMessage(
        truncated
          ? `Copied ${allLogs.length} of ${totalMatching} (limit reached)`
          : `Copied ${allLogs.length} logs`
      );
    } catch (reason) {
      showCopyMessage(reason instanceof Error ? reason.message : "Copy failed");
    } finally {
      setCopying(null);
    }
  };

  const copyRawLog = async (log: LogRecord) => {
    await copyText(JSON.stringify(log.raw, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex min-h-[calc(100vh-5rem)] flex-col gap-3 font-sans">
      <LogsHeader
        isRefreshing={isRefreshing}
        lastUpdated={lastUpdated}
        onRefresh={refresh}
        onCopyText={() => void handleCopyAll("text")}
        onCopyJson={() => void handleCopyAll("json")}
        copying={copying}
        copyMessage={copyMessage}
        canViewUserActivity={filters.user !== "ALL"}
        onViewUserActivity={openUserActivityFromFilter}
      />

      <LogsFilters
        filters={filters}
        applications={applications}
        events={events}
        users={users}
        onChange={updateFilters}
      />

      {activityScope ? (
        <UserActivityPanel
          key={`${activityScope.entityType}:${activityScope.value}`}
          scope={activityScope}
          appNames={appNames}
          onClose={() => setActivityScope(null)}
        />
      ) : null}

      {error && logs.length === 0 ? (
        <ErrorState title="Logs API error" message={error} onRetry={refresh} />
      ) : null}

      {!error || logs.length > 0 ? (
        <LogsTable
          logs={filteredLogs}
          isLoading={isLoading}
          isFetching={isRefreshing && !isLoading}
          selectedId={selectedLog?.id ?? null}
          onSelect={setSelectedLog}
          matchHint={matchHint}
        />
      ) : null}

      {error && logs.length > 0 ? (
        <ErrorState title="Refresh failed; showing the last successful results" message={error} onRetry={refresh} />
      ) : null}

      <LogsPagination
        page={safePage}
        pageCount={pageCount}
        total={total}
        pageSize={pageSize}
        isFetching={isRefreshing && !isLoading}
        onPageChange={(nextPage) => setPage(Math.min(Math.max(nextPage, 1), Math.max(pageCount, 1)))}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      <LogDetailsDrawer
        log={selectedLog}
        copied={copied}
        onCopy={copyRawLog}
        onClose={() => {
          setSelectedLog(null);
          setCopied(false);
        }}
        onViewActivity={openActivityFromDrawer}
      />
    </div>
  );
}
