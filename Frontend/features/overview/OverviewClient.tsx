"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api-client";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface Incident {
  id: string;
  title: string;
  severity: string;
  risk_score: number;
  status: string;
}

interface Overview {
  events_total: number;
  events_24h: number;
  last_event_at: string | null;
  open_incidents: number;
  incidents_by_severity: Record<string, number>;
  events_per_hour: { hour: string; count: number }[];
  recent_incidents: Incident[];
}

interface ApplicationSummary {
  id: string;
  workspace_id: string;
  name: string;
  status: string;
  revoked_at?: string | null;
}

interface WorkspaceSummary {
  id: string;
  name: string;
  is_synthetic: boolean;
}

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [apps, setApps] = useState<ApplicationSummary[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    Promise.all([
      apiJson<Overview>("/v1/stats/overview"),
      apiJson<ApplicationSummary[]>("/v1/applications").catch(() => [] as ApplicationSummary[]),
      apiJson<WorkspaceSummary[]>("/v1/workspaces").catch(() => [] as WorkspaceSummary[]),
    ])
      .then(([result, appRows, workspaceRows]) => {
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
      })
      .catch((e) => setError(e.message || "Unable to load overview."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <Skeleton rows={8} />;
  if (error) return <ErrorState title="Overview failed to load" message={error} onRetry={load} />;
  if (!data || (data.events_total === 0 && data.open_incidents === 0)) {
    return (
      <EmptyState
        title="No activity in this workspace"
        description="Events and incidents will appear here when the backend receives data."
      />
    );
  }

  const hours = data.events_per_hour ?? [];
  const max = Math.max(1, ...hours.map((item) => item.count));
  const points = hours.map((item, index) => `${index * 12},${70 - (item.count / max) * 60}`).join(" ");
  const severities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const peakScore = data.recent_incidents?.length
    ? Math.max(...data.recent_incidents.map((item) => item.risk_score))
    : 0;
  const activeApps = apps.filter((app) => !app.revoked_at && app.status === "active").length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Events · 24h", String(data.events_24h)],
          ["Events · total", String(data.events_total)],
          ["Open incidents", String(data.open_incidents)],
          ["Peak recent score", `${peakScore}/100`],
          ["Active applications", `${activeApps}/${apps.length}`],
          ["Last event", data.last_event_at ? new Date(data.last_event_at).toLocaleString() : "Not provided"],
        ].map(([label, value]) => (
          <section key={label} className="pane p-4">
            <p className="text-xs text-text-muted">{label}</p>
            <p className="mt-2 text-lg font-semibold">{value}</p>
          </section>
        ))}
      </div>
      {workspace ? (
        <section className="pane flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-text-muted">
          <span>Workspace: <strong className="text-foreground">{workspace.name}</strong></span>
          <span>{apps.length ? apps.map((app) => app.name).join(", ") : "No applications registered"}</span>
        </section>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="pane p-4">
          <h2 className="mb-3 font-semibold">Events per hour</h2>
          <svg viewBox="0 0 276 80" role="img" aria-label="Events per hour chart" className="h-40 w-full">
            <polyline fill="none" stroke="var(--color-accent)" strokeWidth="2" points={points} />
            {hours.map((item, index) => (
              <circle key={item.hour} cx={index * 12} cy={70 - (item.count / max) * 60} r="1.5" fill="var(--color-accent)" />
            ))}
          </svg>
          <div className="flex justify-between text-xs text-text-muted">
            <span>24 hours ago</span>
            <span>Now</span>
          </div>
        </section>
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
                  <span className="text-right">{value}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      <section className="pane overflow-hidden">
        <div className="pane-header px-4 py-3 font-semibold">Recent incidents</div>
        {data.recent_incidents?.length ? (
          <div className="divide-y divide-border">
            {data.recent_incidents.map((incident) => (
              <Link key={incident.id} href={`/incidents/${incident.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised">
                <span>{incident.title}</span>
                <span className="flex items-center gap-3">
                  <SeverityBadge severity={incident.severity} />
                  <span className="text-xs text-text-muted">{incident.risk_score}/100</span>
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
