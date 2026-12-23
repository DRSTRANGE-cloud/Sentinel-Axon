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
  fetchEventFacets,
  filtersToServerParams,
  timeRangeToSince,
  type EventFacets,
  type LogFilters,
  type LogRecord,
} from "@/features/logs";
import { copyText, fetchAllMatchingLogs, formatLogLine } from "@/features/logs/copy";
import { deriveLevel, describeEvent, ipDisplay, readableEventType, shortUserId, userLabel } from "@/features/logs/format";
import { useEventLogs } from "@/features/logs/hooks";
import { fetchEntityTimeline } from "@/features/forensics/api";
import type { ForensicEvent } from "@/features/forensics/types";
import { useApplications, resolveAppName } from "@/features/applications/hooks";
import { useIncidentsCache } from "@/features/incidents/hooks";
import { useSlowLoadNotice } from "@/hooks/useSlowLoadNotice";
import { ErrorState } from "@/components/ui/ErrorState";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface ActivityScope {
  entityType: "user_identifier" | "ip_address";
  value: string;
  label: string;
}

const ACTIVITY_PAGE_SIZE = 15;
const EMPTY_FACETS: EventFacets = { users: [], event_types: [], ips: [] };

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
        <div className="scroll-shadow-x overflow-x-auto">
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
                const ip = ipDisplay(ev.ipAddress);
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
                    <td className={`px-3 py-2 font-mono text-[11px] text-text-muted ${ip.note ? "italic" : ""}`} title={ip.note ?? undefined}>
                      {ip.text}
                    </td>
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
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [live, setLive] = useState(true);
  const [selectedLog, setSelectedLog] = useState<LogRecord | null>(null);
  const [activityScope, setActivityScope] = useState<ActivityScope | null>(null);
  const [facets, setFacets] = useState<EventFacets>(EMPTY_FACETS);
  const [copied, setCopied] = useState(false);
  const [copying, setCopying] = useState<"text" | "json" | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const rawCopyTimerRef = useRef<number | null>(null);
  const facetsTicketRef = useRef(0);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (rawCopyTimerRef.current) window.clearTimeout(rawCopyTimerRef.current);
    };
  }, []);

  const { applications: registeredApps, appNames } = useApplications();
  const { openBySubject } = useIncidentsCache();

  // Debounce search text before hitting GET /v1/events?q=...
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(filters.search);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  const scopeSince = useMemo(() => timeRangeToSince(filters.timeRange), [filters.timeRange]);
  const serverParams = useMemo(
    () => ({
      ...filtersToServerParams(filters, debouncedSearch),
      since: scopeSince,
    }),
    [filters, debouncedSearch, scopeSince]
  );

  // Fetch dataset-wide filter options whenever application or time range changes.
  useEffect(() => {
    const ticket = ++facetsTicketRef.current;
    let active = true;
    fetchEventFacets({
      applicationId: filters.application === "ALL" ? undefined : filters.application,
      since: scopeSince,
    })
      .then((result) => {
        if (active && ticket === facetsTicketRef.current) setFacets(result);
      })
      .catch(() => {
        // Keep existing facet options if refresh fails transiently.
      });
    return () => {
      active = false;
    };
  }, [filters.application, scopeSince]);

  const { logs, total, isLoading, isRefreshing, error, lastUpdated, refresh, setError } = useEventLogs({
    page,
    pageSize,
    ...serverParams,
    appNames,
    live,
  });

  const isWaking = useSlowLoadNotice(isLoading && logs.length === 0);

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

  const applications = useMemo(
    () =>
      [...registeredApps]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((app) => ({ value: app.id, label: app.name })),
    [registeredApps]
  );

  const events = useMemo(
    () =>
      facets.event_types.map((item) => ({
        value: item.event_type,
        label: `${readableEventType(item.event_type)} (${item.count})`,
      })),
    [facets.event_types]
  );

  const users = useMemo(
    () =>
      facets.users.map((item) => {
        const shortId = shortUserId(item.user_identifier);
        const label = item.label ? `${item.label} (${shortId})` : shortId || item.user_identifier;
        return { value: item.user_identifier, label };
      }),
    [facets.users]
  );

  const ips = useMemo(
    () =>
      facets.ips.map((item) => {
        const display = ipDisplay(item.ip_address);
        const label = display.note ? `${display.text} [${item.ip_address}] (${item.count})` : `${display.text} (${item.count})`;
        return { value: item.ip_address, label };
      }),
    [facets.ips]
  );

  const pageCount = Math.ceil(total / pageSize);
  const safePage = pageCount > 0 ? Math.min(page, pageCount) : 1;

  const updateFilters = (nextFilters: LogFilters) => {
    if (nextFilters.user !== filters.user && activityScope?.entityType === "user_identifier") {
      if (nextFilters.user === "ALL") {
        setActivityScope(null);
      } else {
        const nextLabel =
          facets.users.find((u) => u.user_identifier === nextFilters.user)?.label ??
          userLabel({ user_identifier: nextFilters.user });
        setActivityScope({ entityType: "user_identifier", value: nextFilters.user, label: nextLabel });
      }
    }
    setFilters(nextFilters);
    setPage(1);
    setError(null);
  };

  const clearAllFilters = () => {
    setFilters(defaultLogFilters);
    setDebouncedSearch("");
    setActivityScope(null);
    setPage(1);
    setError(null);
  };

  const openUserActivityFromFilter = () => {
    if (filters.user === "ALL") return;
    const matchedLabel =
      facets.users.find((u) => u.user_identifier === filters.user)?.label ??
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
        filters: { ...filters, search: debouncedSearch },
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
    if (rawCopyTimerRef.current) window.clearTimeout(rawCopyTimerRef.current);
    rawCopyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex min-h-[calc(100vh-5rem)] flex-col gap-3 font-sans">
      <LogsHeader
        isRefreshing={isRefreshing}
        lastUpdated={lastUpdated}
        live={live}
        onToggleLive={() => setLive((current) => !current)}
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
        ips={ips}
        onChange={updateFilters}
        onClearAll={clearAllFilters}
      />

      {isWaking ? (
        <div role="status" className="border border-severity-medium/50 bg-surface px-3 py-2 text-xs text-severity-medium">
          Backend is waking up (free tier)…
        </div>
      ) : null}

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
          logs={enrichedLogs}
          isLoading={isLoading}
          isFetching={isRefreshing && !isLoading}
          selectedId={selectedLog?.id ?? null}
          openBySubject={openBySubject}
          onSelect={setSelectedLog}
          onFilterUser={(userId) => updateFilters({ ...filters, user: userId })}
          onFilterIp={(ip) => updateFilters({ ...filters, ip })}
          onFilterEvent={(eventType) => updateFilters({ ...filters, event: eventType })}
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
