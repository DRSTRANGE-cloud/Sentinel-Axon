
"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "./DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useForensicEvent } from "../hooks";

export default function ForensicsView() {
  return <Suspense fallback={<Skeleton rows={6} />}><ForensicsContent /></Suspense>;
}

function ForensicsContent() {
  const search = useSearchParams();
  const eventId = search.get("eventId") ?? undefined;
  const { event, isLoading: loading, error } = useForensicEvent(eventId);

  if (loading) return <Skeleton rows={6} />;
  if (error) return <ErrorState title="Could not load event details" message={error} />;
  if (!event) return <EmptyState title="No matching event" description={eventId ? "The selected event was not present in the latest events response." : "The events endpoint returned no records."} />;

  const details: Array<[string, string]> = [
    ["Timestamp", event.timestamp], ["Event type", event.eventType], ["Application", event.application],
    ["User", event.userIdentifier ?? "—"], ["Source IP", event.ipAddress ?? "—"],
    ["Device", event.deviceName ?? "—"], ["Location", event.location ?? "—"],
    ["User agent", event.userAgent ?? "—"], ["Risk points", String(event.riskPoints)],
  ];
  const rawEvent = { id: event.id, created_at: event.timestamp, application_id: event.application, event_type: event.eventType, user_identifier: event.userIdentifier, ip_address: event.ipAddress, user_agent: event.userAgent, device_name: event.deviceName, location: event.location, event_metadata: event.metadata, risk_points: event.riskPoints };

  return <div className="space-y-3">
    <section className="flex flex-wrap items-start justify-between gap-3 border border-border bg-surface p-4">
      <div><p className="text-xs uppercase tracking-wide text-text-muted">Event ID</p><h2 className="mt-1 break-all font-mono text-sm">{event.id}</h2></div>
      <SeverityBadge severity={event.severity} />
    </section>
    <section className="border border-border bg-surface p-4">
      <h2 className="mb-3 text-sm font-semibold">Event fields</h2>
      <DataTable><tbody>{details.map(([label, value]) => <tr key={label} className="border-t border-border"><th scope="row" className="w-40 px-3 py-2 text-left text-xs font-medium text-text-muted">{label}</th><td className={`break-all px-3 py-2 text-xs ${["Timestamp", "Source IP"].includes(label) ? "font-mono" : ""}`}>{value}</td></tr>)}</tbody></DataTable>
    </section>
    <section className="border border-border bg-surface">
      <div className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">Event metadata</h2><p className="mt-1 text-xs text-text-muted">JSON supplied by the event record. Fields vary by event.</p></div>
      <pre className="overflow-auto p-4 font-mono text-xs leading-5">{JSON.stringify(event.metadata, null, 2)}</pre>
    </section>
    <details className="border border-border bg-surface"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Complete event record</summary><pre className="overflow-auto border-t border-border p-4 font-mono text-xs leading-5">{JSON.stringify(rawEvent, null, 2)}</pre></details>
  </div>;
}
