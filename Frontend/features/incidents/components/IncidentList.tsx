"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchIncidents, type IncidentSummary } from "../api";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiJson } from "@/lib/api-client";

interface ApplicationOption { id: string; name: string; }
export default function IncidentList() {
  const [rows, setRows] = useState<IncidentSummary[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [severity, setSeverity] = useState(""); const [status, setStatus] = useState(""); const [applicationId, setApplicationId] = useState(""); const [apps, setApps] = useState<ApplicationOption[]>([]);
  const load = useCallback(() => { fetchIncidents({ severity, status, application_id: applicationId }).then((data) => { setRows(data.incidents); setError(""); }).catch((e) => setError(e.message || "Unable to load incidents.")).finally(() => setLoading(false)); }, [severity, status, applicationId]);
  useEffect(() => { apiJson<ApplicationOption[]>("/v1/applications").then(setApps).catch(() => undefined); }, []);
  useEffect(() => { load(); }, [load]);
  const appNames = useMemo(() => new Map(apps.map((app) => [app.id, app.name])), [apps]);
  return <div className="space-y-4"><div className="flex flex-wrap gap-3"><label className="text-xs text-text-muted">Severity<select aria-label="Filter by severity" value={severity} onChange={(e) => setSeverity(e.target.value)} className="ml-2 border border-border bg-surface px-2 py-1 text-foreground"><option value="">All</option>{["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((x) => <option key={x}>{x}</option>)}</select></label><label className="text-xs text-text-muted">Status<select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="ml-2 border border-border bg-surface px-2 py-1 text-foreground"><option value="">All</option>{["open", "investigating", "resolved", "false_positive"].map((x) => <option key={x}>{x}</option>)}</select></label><label className="text-xs text-text-muted">Application<select aria-label="Filter by application" value={applicationId} onChange={(e) => setApplicationId(e.target.value)} className="ml-2 border border-border bg-surface px-2 py-1 text-foreground"><option value="">All</option>{apps.map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}</select></label></div>
    {loading ? <Skeleton rows={6} /> : error ? <ErrorState title="Incidents failed to load" message={error} onRetry={load} /> : !rows.length ? <EmptyState title="No incidents found" description="No records match the selected filters." /> : <section className="pane overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="pane-header"><tr>{["Incident", "Severity", "Score", "Status", "Application", "Last activity"].map((name) => <th key={name} className="px-4 py-3">{name}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={row.id} className="border-t border-border hover:bg-surface-raised"><td className="px-4 py-3"><Link className="text-accent hover:underline" href={`/incidents/${row.id}`}>{row.title}</Link></td><td className="px-4 py-3"><SeverityBadge severity={row.severity} /></td><td className="px-4 py-3">{row.risk_score}/100</td><td className="px-4 py-3">{row.status}</td><td className="px-4 py-3 text-xs">{appNames.get(row.application_id) || row.application_id}</td><td className="px-4 py-3">{row.last_event_at ? new Date(row.last_event_at).toLocaleString() : "Not provided"}</td></tr>)}</tbody></table></section>}</div>;
}
