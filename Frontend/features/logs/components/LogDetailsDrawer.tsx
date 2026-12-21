"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Copy, History, X } from "lucide-react";
import type { LogRecord } from "@/features/logs";
import { describeEvent } from "../format";
import { fetchEntityTimeline } from "@/features/forensics/api";
import type { ForensicEvent } from "@/features/forensics/types";
import { fetchIncidents, type IncidentSummary } from "@/features/incidents/api";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface LogDetailsDrawerProps {
  log: LogRecord | null;
  copied: boolean;
  onCopy: (log: LogRecord) => void;
  onClose: () => void;
  onViewActivity?: (entityType: "user_identifier" | "ip_address", value: string, label: string) => void;
}

let cachedIncidents: IncidentSummary[] | null = null;
let inflightIncidents: Promise<IncidentSummary[]> | null = null;

function loadIncidentsOnce(): Promise<IncidentSummary[]> {
  if (cachedIncidents) return Promise.resolve(cachedIncidents);
  if (inflightIncidents) return inflightIncidents;
  inflightIncidents = fetchIncidents()
    .then((data) => {
      cachedIncidents = data.incidents;
      return data.incidents;
    })
    .finally(() => {
      inflightIncidents = null;
    });
  return inflightIncidents;
}

export function LogDetailsDrawer({
  log,
  copied,
  onCopy,
  onClose,
  onViewActivity,
}: LogDetailsDrawerProps) {
  if (!log) return null;
  return (
    <LogDetailsDrawerContent
      key={log.id}
      log={log}
      copied={copied}
      onCopy={onCopy}
      onClose={onClose}
      onViewActivity={onViewActivity}
    />
  );
}

function LogDetailsDrawerContent({
  log,
  copied,
  onCopy,
  onClose,
  onViewActivity,
}: {
  log: LogRecord;
  copied: boolean;
  onCopy: (log: LogRecord) => void;
  onClose: () => void;
  onViewActivity?: (entityType: "user_identifier" | "ip_address", value: string, label: string) => void;
}) {
  const userId = log.userId ?? null;
  const ip = log.ip ?? null;

  const [recentEvents, setRecentEvents] = useState<ForensicEvent[]>([]);
  const [activityLoading, setActivityLoading] = useState(Boolean(userId));
  const [relatedIncidents, setRelatedIncidents] = useState<IncidentSummary[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchEntityTimeline("user_identifier", userId, { limit: 8, offset: 0, order: "desc" })
      .then((result) => {
        if (active) setRecentEvents(result.events);
      })
      .catch(() => {
        if (active) setRecentEvents([]);
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    loadIncidentsOnce()
      .then((rows) => {
        if (!active) return;
        const matched = rows.filter(
          (inc) =>
            (userId && inc.subject === userId) ||
            (ip && inc.subject === ip)
        );
        setRelatedIncidents(matched);
      })
      .catch(() => {
        if (active) setRelatedIncidents([]);
      })
      .finally(() => {
        if (active) setIncidentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, ip]);

  const rawText = JSON.stringify(log.raw, null, 2);
  const device = typeof log.raw.device_name === "string" && log.raw.device_name ? log.raw.device_name : "Not provided";
  const location = typeof log.raw.location === "string" && log.raw.location ? log.raw.location : "Not provided";

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/45" role="dialog" aria-modal="true" aria-labelledby="log-details-title">
      <button className="flex-1 cursor-default" aria-label="Close log details" onClick={onClose} />
      <aside className="flex h-full w-full max-w-xl flex-col border-l border-border bg-surface">
        <div className="pane-header flex items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="font-sans text-[10px] font-bold tracking-wider text-text-muted">LOG DETAILS</p>
            <h2 id="log-details-title" className="mt-1 break-words text-sm font-bold text-foreground">
              {log.sentence}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border bg-surface hover:border-accent"
            aria-label="Close log details"
          >
            <X className="h-4 w-4 text-foreground" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Detail label="Time" value={log.timestamp} mono />
            <div className="border border-border bg-background p-3">
              <dt className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">Level</dt>
              <dd className="mt-2"><SeverityBadge severity={log.level} /></dd>
            </div>
            <Detail label="User" value={log.userLabel} />
            <Detail label="User ID" value={log.userId ?? "Not provided"} mono />
            <Detail label="Event" value={log.event} />
            <Detail label="Risk points" value={String(log.riskPoints)} mono />
            <Detail label="IP" value={log.ip ?? "Not provided"} mono />
            <Detail label="Application" value={log.applicationName} />
            <Detail label="Device" value={device} />
            <Detail label="Location" value={location} />
            {log.details.length ? (
              <div className="border border-border bg-background p-3 sm:col-span-2">
                <dt className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Additional details
                </dt>
                <dd className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  {log.details.map(([label, value]) => (
                    <div key={`${label}-${value}`} className="min-w-0">
                      <span className="text-text-muted">{label}: </span>
                      <span className="break-words text-foreground">{value}</span>
                    </div>
                  ))}
                </dd>
              </div>
            ) : null}
          </dl>

          <section className="space-y-2 border border-border bg-background p-3">
            <h3 className="font-sans text-xs font-bold tracking-wider text-foreground">
              Activity by {log.userLabel}
            </h3>
            {!userId ? (
              <p className="text-xs text-text-muted">No user identifier recorded for this event.</p>
            ) : activityLoading ? (
              <p className="text-xs text-text-muted">Loading recent activity…</p>
            ) : recentEvents.length ? (
              <ul className="divide-y divide-border text-xs">
                {recentEvents.map((ev) => {
                  const desc = describeEvent({
                    event_type: ev.eventType,
                    user_identifier: ev.userIdentifier,
                    ip_address: ev.ipAddress,
                    device_name: ev.deviceName,
                    location: ev.location,
                    risk_points: ev.riskPoints,
                    event_metadata: ev.metadata,
                  });
                  return (
                    <li key={ev.id} className="flex flex-col gap-0.5 py-1.5">
                      <span className="text-foreground">{desc.sentence}</span>
                      <span className="font-mono text-[10px] text-text-muted">{ev.timestamp}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-text-muted">No recent activity found.</p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {userId && onViewActivity ? (
                <button
                  type="button"
                  onClick={() => onViewActivity("user_identifier", userId, log.userLabel)}
                  className="inline-flex items-center gap-1.5 border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:border-accent"
                >
                  <History className="h-3.5 w-3.5" />
                  View user activity
                </button>
              ) : null}
              {ip && onViewActivity ? (
                <button
                  type="button"
                  onClick={() => onViewActivity("ip_address", ip, ip)}
                  className="border border-border px-3 py-1.5 text-xs text-accent hover:border-accent"
                >
                  All activity from this IP
                </button>
              ) : null}
            </div>
          </section>

          <section className="space-y-2 border border-border bg-background p-3">
            <h3 className="font-sans text-xs font-bold tracking-wider text-foreground">
              Related Incidents
            </h3>
            {incidentsLoading ? (
              <p className="text-xs text-text-muted">Checking incidents…</p>
            ) : relatedIncidents.length ? (
              <ul className="space-y-2">
                {relatedIncidents.map((inc) => (
                  <li key={inc.id} className="flex items-center justify-between gap-2 border border-border bg-surface p-2 text-xs">
                    <Link href={`/incidents/${inc.id}`} className="truncate text-accent hover:underline">
                      {inc.title}
                    </Link>
                    <SeverityBadge severity={inc.severity} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-text-muted">No incidents involve this user.</p>
            )}
          </section>

          <details className="border border-border bg-background">
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-text-muted hover:text-foreground">
              Raw JSON
            </summary>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-border p-3 font-mono text-[11px] leading-5 text-foreground">
              {rawText}
            </pre>
          </details>
        </div>

        <div className="pane-header border-t border-border p-3">
          <button
            type="button"
            onClick={() => onCopy(log)}
            className="flex w-full items-center justify-center gap-2 rounded bg-accent py-2 font-sans text-xs font-bold text-[#14171a] transition-all hover:opacity-90"
          >
            <Copy className="h-4 w-4" />
            {copied ? "LOG COPIED" : "COPY RAW LOG"}
          </button>
        </div>
      </aside>
    </div>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 border border-border bg-background p-3">
      <dt className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className={`mt-1.5 break-words text-xs text-foreground ${mono ? "font-mono text-[11px]" : ""}`}>{value}</dd>
    </div>
  );
}
