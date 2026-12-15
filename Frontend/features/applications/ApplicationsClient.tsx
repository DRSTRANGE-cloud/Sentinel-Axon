"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api-client";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";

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
    <section className="pane overflow-x-auto">
      <table className="w-full min-w-[780px] text-left text-sm">
        <thead className="pane-header">
          <tr>
            {["Name", "Workspace", "Environment", "Key prefix", "State", "Events · 24h", "Last event"].map((name) => (
              <th key={name} className="px-4 py-3">{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((app) => (
            <tr key={app.id} className="border-t border-border">
              <td className="px-4 py-3">{app.name}</td>
              <td className="px-4 py-3">{workspaceNames.get(app.workspace_id) || app.workspace_id}</td>
              <td className="px-4 py-3">{app.environment}</td>
              <td className="px-4 py-3 font-mono">{app.api_key_prefix || "Not provided"}</td>
              <td className="px-4 py-3">{app.revoked_at || app.status !== "active" ? "Revoked" : "Active"}</td>
              <td className="px-4 py-3">{app.events_24h}</td>
              <td className="px-4 py-3">{app.last_event_at ? new Date(app.last_event_at).toLocaleString() : "Not provided"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
