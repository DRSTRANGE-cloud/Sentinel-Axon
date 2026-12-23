"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchIncidents, type IncidentSummary } from "../api";
import { ApplicationsStrip } from "./ApplicationsStrip";
import { apiJson } from "@/lib/api-client";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useApplications, resolveAppName } from "@/features/applications/hooks";
import { formatIstTimestamp } from "@/lib/time";

interface WorkspaceSummary {
  id: string;
  name: string;
}

export default function IncidentList() {
  const [rows, setRows] = useState<IncidentSummary[]>([]);
  const [openCounts, setOpenCounts] = useState<Map<string, number> | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const { applications, appNames, isLoading: appsLoading, reload: reloadApplications } = useApplications();

  const requestIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const hasLoadedRef = useRef(false);

  const loadOpenCounts = useCallback(async () => {
    try {
      const res = await fetchIncidents({ status: "open", limit: 100 });
      const counts = new Map<string, number>();
      for (const incident of res.incidents) {
        counts.set(incident.application_id, (counts.get(incident.application_id) ?? 0) + 1);
      }
      setOpenCounts(counts);
    } catch {
      setOpenCounts(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiJson<WorkspaceSummary[]>("/v1/workspaces")
      .then((ws) => {
        if (active) setWorkspaces(ws);
      })
      .catch(() => {
        // Keep empty list when workspace names cannot be loaded.
      });
    return () => {
      active = false;
    };
  }, []);

  const workspaceNames = useMemo(
    () => new Map(workspaces.map((ws) => [ws.id, ws.name])),
    [workspaces]
  );

  const load = useCallback(
    async (options: { initial?: boolean; refreshStrip?: boolean } = {}) => {
      if (!options.initial && !options.refreshStrip && inFlightRef.current) return;
      const ticket = ++requestIdRef.current;
      inFlightRef.current = true;
      if (options.initial || !hasLoadedRef.current) setIsLoading(true);
      else setIsRefreshing(true);
      try {
        const tasks: Promise<unknown>[] = [
          fetchIncidents({ severity, status, application_id: applicationId }),
          loadOpenCounts(),
        ];
        if (options.refreshStrip) {
          tasks.push(reloadApplications(true));
        }
        const [data] = (await Promise.all(tasks)) as [Awaited<ReturnType<typeof fetchIncidents>>];
        if (ticket !== requestIdRef.current) return;
        setRows(data.incidents);
        hasLoadedRef.current = true;
        setHasLoaded(true);
        setError("");
        setLastUpdated(new Date().toISOString());
      } catch (e) {
        if (ticket !== requestIdRef.current) return;
        setError(e instanceof Error ? e.message : "Unable to load incidents.");
      } finally {
        if (ticket === requestIdRef.current) {
          inFlightRef.current = false;
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [severity, status, applicationId, loadOpenCounts, reloadApplications]
  );

  useEffect(() => {
    const startTimer = window.setTimeout(() => {
      void load({ initial: true });
    }, 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void load({ refreshStrip: true });
    }, 30_000);
    const onVisibility = () => {
      if (!document.hidden) void load({ refreshStrip: true });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      requestIdRef.current += 1;
      window.clearTimeout(startTimer);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  return (
    <div className="space-y-4">
      <ApplicationsStrip
        applications={applications}
        workspaceNames={workspaceNames}
        openCounts={openCounts}
        selectedAppId={applicationId}
        isLoading={appsLoading}
        onSelect={setApplicationId}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
            Severity
            <select
              aria-label="Filter by severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="min-h-[40px] border border-border bg-surface px-2.5 text-xs font-normal normal-case tracking-normal text-foreground focus:border-accent focus:outline-none sm:min-h-0 sm:h-9"
            >
              <option value="">All</option>
              {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
            Status
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="min-h-[40px] border border-border bg-surface px-2.5 text-xs font-normal normal-case tracking-normal text-foreground focus:border-accent focus:outline-none sm:min-h-0 sm:h-9"
            >
              <option value="">All</option>
              {["open", "investigating", "resolved", "false_positive"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="col-span-2 flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-text-muted sm:col-span-1">
            Application
            <select
              aria-label="Filter by application"
              value={applicationId}
              onChange={(e) => setApplicationId(e.target.value)}
              className="min-h-[40px] min-w-[10rem] border border-border bg-surface px-2.5 text-xs font-normal normal-case tracking-normal text-foreground focus:border-accent focus:outline-none sm:min-h-0 sm:h-9"
            >
              <option value="">All</option>
              {applications.map((app) => (
                <option key={app.id} value={app.id}>
                  {app.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <RefreshButton
          onRefresh={() => load({ refreshStrip: true })}
          isRefreshing={isRefreshing || isLoading}
          lastUpdated={lastUpdated}
        />
      </div>

      {isLoading ? (
        <Skeleton rows={6} />
      ) : error && !hasLoaded ? (
        <ErrorState title="Incidents failed to load" message={error} onRetry={() => void load({ initial: true, refreshStrip: true })} />
      ) : !rows.length ? (
        <EmptyState title="No incidents found" description="No records match the selected filters." />
      ) : (
        <>
          {error ? (
            <ErrorState title="Refresh failed; showing the last successful results" message={error} onRetry={() => void load({ refreshStrip: true })} />
          ) : null}
          <section className="pane overflow-hidden">
            <div className="scroll-shadow-x overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-border bg-[#0f1318] text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  <tr>
                    {["Incident", "Severity", "Score", "Status", "Application", "Last activity"].map((name) => (
                      <th key={name} className="whitespace-nowrap px-4 py-3">{name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252b32]">
                  {rows.map((row) => (
                    <tr key={row.id} className="transition-colors hover:bg-surface-raised">
                      <td className="px-4 py-3 font-medium">
                        <Link className="text-accent hover:underline" href={`/incidents/${row.id}`}>
                          {row.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <SeverityBadge severity={row.severity} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{row.risk_score}/100</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs capitalize text-text-muted">
                        {(row.status || "open").replaceAll("_", " ")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-text-muted">{resolveAppName(row.application_id, appNames)}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-text-muted">
                        {row.last_event_at ? formatIstTimestamp(row.last_event_at) : "Not provided"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
