"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api-client";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";

import { formatIstTimestamp } from "@/lib/time";

interface Application {
  id: string;
  workspace_id: string;
  name: string;
  environment: string;
  api_key_prefix?: string | null;
  revoked_at?: string | null;
  events_24h: number;
  last_event_at?: string | null;
  status: string;
}

interface Workspace {
  id: string;
  name: string;
  is_synthetic: boolean;
}

export default function ApplicationsPage() {
  const [rows, setRows] = useState<Application[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    Promise.all([
      apiJson<Application[]>("/v1/applications"),
      apiJson<Workspace[]>("/v1/workspaces").catch(() => [] as Workspace[]),
    ])
      .then(([apps, ws]) => {
        setRows(apps);
        setWorkspaces(ws);
        setError("");
      })
      .catch((e) => setError(e.message || "Unable to load applications."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const workspaceNames = useMemo(
    () => new Map(workspaces.map((ws) => [ws.id, ws.name])),
    [workspaces]
  );

  if (loading) return <Skeleton rows={6} />;
  if (error) return <ErrorState title="Applications failed to load" message={error} onRetry={load} />;
  if (!rows.length) return <EmptyState title="No applications" description="Applications connected to this workspace will appear here." />;

  return (
    <section className="pane overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-[#0f1318] text-[10px] font-bold uppercase tracking-wider text-text-muted">
            <tr>
              {["Name", "Workspace", "Environment", "Key prefix", "State", "Events · 24h", "Last event"].map((name) => (
                <th key={name} className="px-4 py-3 whitespace-nowrap">{name}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#252b32]">
            {rows.map((app) => (
              <tr key={app.id} className="transition-colors hover:bg-surface-raised">
                <td className="px-4 py-3 font-medium text-foreground">{app.name}</td>
                <td className="px-4 py-3 text-text-muted">{workspaceNames.get(app.workspace_id) || app.workspace_id}</td>
                <td className="px-4 py-3 uppercase text-xs text-text-muted">{app.environment}</td>
                <td className="px-4 py-3 font-mono text-xs">{app.api_key_prefix || "Not provided"}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                      app.revoked_at || app.status !== "active"
                        ? "border-severity-high/50 bg-severity-high/10 text-severity-high"
                        : "border-severity-low/50 bg-severity-low/10 text-severity-low"
                    }`}
                  >
                    {app.revoked_at || app.status !== "active" ? "Revoked" : "Active"}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{app.events_24h}</td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-text-muted">
                  {app.last_event_at ? formatIstTimestamp(app.last_event_at) : "Not provided"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
