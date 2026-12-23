"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiJson, isRetryableError } from "@/lib/api-client";
import { formatIstHour, formatIstTime, formatIstTimestamp } from "@/lib/time";
import { fetchApplicationsOnce, type ApplicationInfo } from "@/features/applications/hooks";
import { useSlowLoadNotice } from "@/hooks/useSlowLoadNotice";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface Incident {
  id: string;
  title: string;
  severity: string;
  risk_score: number;
  status: string;
}

interface HourBucket {
  hour: string;
  count: number;
}

interface Overview {
  events_total: number;
  events_24h: number;
  last_event_at: string | null;
  open_incidents: number;
  incidents_by_severity: Record<string, number>;
  events_per_hour: HourBucket[];
  recent_incidents: Incident[];
}

interface WorkspaceSummary {
  id: string;
  name: string;
  is_synthetic: boolean;
}

const POLL_INTERVAL_MS = 30_000;

function niceChartMax(rawMax: number): number {
  if (rawMax <= 2) return 2;
  if (rawMax <= 4) return 4;
  if (rawMax <= 6) return 6;
  if (rawMax <= 10) return 10;
  if (rawMax <= 20) return 20;
  const magnitude = 10 ** Math.floor(Math.log10(rawMax));
  const scaled = rawMax / magnitude;
  if (scaled <= 2) return 2 * magnitude;
  if (scaled <= 4) return 4 * magnitude;
  if (scaled <= 5) return 5 * magnitude;
  if (scaled <= 6) return 6 * magnitude;
  if (scaled <= 8) return 8 * magnitude;
  return 10 * magnitude;
}

function nextHourLabel(hourLabel: string): string {
  const parsed = Number.parseInt(hourLabel.slice(0, 2), 10);
  if (Number.isNaN(parsed)) return "--:00";
  return `${String((parsed + 1) % 24).padStart(2, "0")}:00`;
}

function formatEventCount(count: number): string {
  return count === 1 ? "1 event" : `${count} events`;
}

function EventsPerHourChart({ hours }: { hours: HourBucket[] }) {
  const counts = hours.map((item) => Math.max(0, Number(item.count) || 0));
  const total24h = counts.reduce((sum, value) => sum + value, 0);
  const rawMax = Math.max(0, ...counts);
  const chartMax = niceChartMax(rawMax);
  const halfMax = chartMax / 2;
  const avgPerHour = hours.length ? total24h / hours.length : 0;

  let peakIndex = -1;
  let peakCount = 0;
  counts.forEach((value, index) => {
    if (value > peakCount) {
      peakCount = value;
      peakIndex = index;
    }
  });
  const peakLabel = peakIndex >= 0 ? formatIstHour(hours[peakIndex].hour) : null;
  const ariaSummary =
    total24h === 0
      ? "Events per hour over the last 24 hours in IST. No events recorded."
      : `Events per hour over the last 24 hours in IST. Total ${formatEventCount(total24h)}. Peak hour ${peakLabel} with ${formatEventCount(peakCount)}.`;

  return (
    <section className="pane flex flex-col overflow-hidden p-3 sm:p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Events per hour (IST)</h2>
        <span className="text-xs text-text-muted">Last 24 hours</span>
      </div>

      {total24h === 0 ? (
        <div
          role="img"
          aria-label={ariaSummary}
          className="flex h-44 items-center justify-center border border-dashed border-border bg-surface-raised/40 text-sm text-text-muted"
        >
          No events in the last 24 hours
        </div>
      ) : (
        <div role="img" aria-label={ariaSummary} className="relative flex h-44 flex-col">
          <div className="flex flex-1 gap-2">
            {/* Y-axis labels */}
            <div className="flex w-7 shrink-0 flex-col justify-between pb-1 text-right font-mono text-[10px] text-text-muted">
              <span>{chartMax}</span>
              <span>{halfMax}</span>
              <span>0</span>
            </div>

            {/* Plot area */}
            <div className="relative flex flex-1 items-end border-b border-border pb-[1px]">
              {/* Horizontal gridlines */}
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 border-t border-border/70" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border/60" />

              <div className="relative z-10 flex h-full w-full items-end gap-[1px] sm:gap-[3px]">
                {hours.map((item, index) => {
                  const count = counts[index];
                  const startHour = formatIstHour(item.hour);
                  const endHour = nextHourLabel(startHour);
                  const isCurrent = index === hours.length - 1;
                  const heightPct = count > 0 ? Math.max(4, (count / chartMax) * 100) : 0;
                  const tooltip = `${startHour}–${endHour} IST · ${formatEventCount(count)}`;

                  return (
                    <div
                      key={item.hour}
                      tabIndex={0}
                      title={tooltip}
                      aria-label={tooltip}
                      className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none focus-visible:ring-1 focus-visible:ring-accent"
                    >
                      {count > 0 ? (
                        <div
                          className={`w-full transition-opacity ${
                            isCurrent ? "bg-accent ring-1 ring-accent/60" : "bg-accent/75 group-hover:bg-accent group-focus-visible:bg-accent"
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      ) : (
                        <div
                          className={`h-[2px] w-full ${
                            isCurrent ? "bg-accent/80" : "bg-border/90 group-hover:bg-text-muted/60"
                          }`}
                        />
                      )}
                      <div
                        className={`pointer-events-none absolute bottom-full z-20 mb-2 hidden whitespace-nowrap border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground shadow-lg group-hover:block group-focus-visible:block ${
                          index < 4 ? "left-0" : index > hours.length - 5 ? "right-0" : "left-1/2 -translate-x-1/2"
                        }`}
                      >
                        {tooltip}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* X-axis labels every 4th hour */}
          <div className="mt-1.5 flex gap-2">
            <div className="w-7 shrink-0" />
            <div className="flex flex-1 gap-[1px] sm:gap-[3px]">
              {hours.map((item, index) => {
                const show = index % 4 === 0 || index === hours.length - 1;
                return (
                  <div
                    key={item.hour}
                    className={`min-w-0 flex-1 overflow-visible whitespace-nowrap text-center font-mono text-[9px] sm:text-[10px] ${
                      index === hours.length - 1 ? "font-semibold text-accent" : "text-text-muted"
                    }`}
                  >
                    {show ? formatIstHour(item.hour) : ""}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Summary row */}
      <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-3 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-text-muted">Total (24h)</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold text-foreground">{total24h}</dd>
        </div>
        <div>
          <dt className="text-text-muted">Peak hour</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold text-foreground">
            {peakLabel ? `${peakLabel} · ${formatEventCount(peakCount)}` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-text-muted">Avg / hour</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold text-foreground">{avgPerHour.toFixed(1)}</dd>
        </div>
      </dl>
    </section>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [apps, setApps] = useState<ApplicationInfo[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const hasDataRef = useRef(false);

  const load = useCallback(async (mode: "initial" | "manual" | "poll" = "manual") => {
    if (mode === "poll" && inFlightRef.current) return;
    const ticket = ++requestIdRef.current;
    inFlightRef.current = true;

    if (mode === "initial" && !hasDataRef.current) setLoading(true);
    else setIsRefreshing(true);

    try {
      const [result, appRows, workspaceRows] = await Promise.all([
        apiJson<Overview>("/v1/stats/overview", {
          onRetry: (attempt, max) => {
            if (ticket === requestIdRef.current) {
              setStatusNotice(`Backend is waking up. Retrying (${attempt}/${max})…`);
            }
          },
        }),
        fetchApplicationsOnce(mode === "manual").catch(() => [] as ApplicationInfo[]),
        apiJson<WorkspaceSummary[]>("/v1/workspaces").catch(() => [] as WorkspaceSummary[]),
      ]);
      if (ticket !== requestIdRef.current) return;

      hasDataRef.current = true;
      setData(result);
      setApps(appRows);
      const appWorkspaceId = appRows[0]?.workspace_id;
      const matched =
        (appWorkspaceId ? workspaceRows.find((w) => w.id === appWorkspaceId) : undefined) ??
        workspaceRows.find((w) => !w.is_synthetic) ??
        workspaceRows[0] ??
        null;
      setWorkspace(matched);
      setError("");
      setRefreshError("");
      setStatusNotice("");
      setLastUpdated(formatIstTime(new Date()));
    } catch (reason: unknown) {
      if (ticket !== requestIdRef.current) return;
      const message = reason instanceof Error ? reason.message : "Unable to load overview.";
      setStatusNotice("");
      if (hasDataRef.current) {
        setRefreshError(
          isRetryableError(reason)
            ? `Unable to reach the backend right now. Showing last loaded data. (${message})`
            : message
        );
      } else {
        setError(message);
      }
    } finally {
      if (ticket === requestIdRef.current) {
        inFlightRef.current = false;
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void load("initial");
    const timer = window.setInterval(() => {
      if (!document.hidden) void load("poll");
    }, POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (!document.hidden) void load("poll");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      requestIdRef.current += 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  const isWaking = useSlowLoadNotice(loading && !data);

  if (loading && !data) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-text-muted">
            {isWaking
              ? "Backend is waking up (free tier)…"
              : statusNotice || "Connecting to Sentinel Axon backend…"}
          </p>
        </div>
        <Skeleton rows={8} />
      </div>
    );
  }

  if (error && !data) {
    return <ErrorState title="Overview failed to load" message={error} onRetry={() => void load("manual")} />;
  }

  if (!data || (data.events_total === 0 && data.open_incidents === 0)) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold">Overview</h1>
          <RefreshButton onRefresh={() => load("manual")} isRefreshing={isRefreshing} lastUpdated={lastUpdated} />
        </div>
        {statusNotice ? (
          <div role="status" className="border border-severity-medium/50 bg-surface px-3 py-2 text-xs text-severity-medium">
            {statusNotice}
          </div>
        ) : null}
        <EmptyState
          title="No activity in this workspace"
          description="Events and incidents will appear here when the backend receives data."
        />
      </div>
    );
  }

  const hours = data.events_per_hour ?? [];
  const severities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const peakScore = data.recent_incidents?.length
    ? Math.max(...data.recent_incidents.map((item) => item.risk_score))
    : 0;
  const activeApps = apps.filter((app) => !app.revoked_at && app.status === "active").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Overview</h1>
          {workspace ? (
            <p className="mt-0.5 text-xs text-text-muted">
              Workspace: <strong className="text-foreground">{workspace.name}</strong>
              {apps.length ? ` · ${apps.map((app) => app.name).join(", ")}` : " · No applications registered"}
            </p>
          ) : null}
        </div>
        <RefreshButton onRefresh={() => load("manual")} isRefreshing={isRefreshing} lastUpdated={lastUpdated} />
      </div>

      {statusNotice ? (
        <div role="status" className="border border-severity-medium/50 bg-surface px-3 py-2 text-xs text-severity-medium">
          {statusNotice}
        </div>
      ) : null}
      {refreshError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border border-severity-high/50 bg-surface px-3 py-2 text-xs text-severity-high">
          <span>{refreshError}</span>
          <button type="button" onClick={() => void load("manual")} className="font-semibold underline">
            Retry
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 md:grid-cols-3 2xl:grid-cols-6">
        <section className="pane p-4">
          <p className="text-xs text-text-muted">Events · 24h</p>
          <p className="mt-2 font-mono text-lg font-semibold">{data.events_24h}</p>
        </section>
        <section className="pane p-4">
          <p className="text-xs text-text-muted">Events · total</p>
          <p className="mt-2 font-mono text-lg font-semibold">{data.events_total}</p>
        </section>
        <Link href="/incidents" className="pane block p-4 transition-colors hover:border-accent">
          <p className="text-xs text-text-muted">Open incidents</p>
          <p className="mt-2 font-mono text-lg font-semibold text-accent">{data.open_incidents}</p>
        </Link>
        <section className="pane p-4">
          <p className="text-xs text-text-muted">Peak score (latest 5)</p>
          <p className="mt-2 font-mono text-lg font-semibold">{peakScore}/100</p>
        </section>
        <Link href="/incidents" className="pane block p-4 transition-colors hover:border-accent">
          <p className="text-xs text-text-muted">Active applications</p>
          <p className="mt-2 font-mono text-lg font-semibold">{activeApps}/{apps.length}</p>
        </Link>
        <section className="pane p-4">
          <p className="text-xs text-text-muted">Last event</p>
          <p className="mt-2 break-words font-mono text-xs font-semibold sm:text-sm">
            {data.last_event_at ? formatIstTimestamp(data.last_event_at) : "Not provided"}
          </p>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <EventsPerHourChart hours={hours} />
        <section className="pane p-4">
          <h2 className="mb-3 font-semibold">Incidents by severity</h2>
          <div className="space-y-3">
            {severities.map((severity) => {
              const value = data.incidents_by_severity?.[severity] ?? 0;
              const total = Math.max(1, ...severities.map((name) => data.incidents_by_severity?.[name] ?? 0));
              return (
                <div key={severity} className="grid grid-cols-[90px_1fr_35px] items-center gap-2 text-xs">
                  <SeverityBadge severity={severity} />
                  <div className="h-2 bg-surface-raised">
                    <div className="h-full bg-accent" style={{ width: `${(value / total) * 100}%` }} />
                  </div>
                  <span className="text-right font-mono">{value}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="pane overflow-hidden">
        <div className="pane-header flex items-center justify-between px-4 py-3">
          <span className="font-semibold">Recent incidents</span>
          <Link href="/incidents" className="text-xs text-accent hover:underline">
            View all
          </Link>
        </div>
        {data.recent_incidents?.length ? (
          <div className="divide-y divide-border">
            {data.recent_incidents.map((incident) => (
              <Link key={incident.id} href={`/incidents/${incident.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised">
                <span className="text-sm">{incident.title}</span>
                <span className="flex items-center gap-3">
                  <SeverityBadge severity={incident.severity} />
                  <span className="font-mono text-xs text-text-muted">{incident.risk_score}/100</span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="p-4 text-sm text-text-muted">No incidents recorded.</p>
        )}
      </section>
    </div>
  );
}
