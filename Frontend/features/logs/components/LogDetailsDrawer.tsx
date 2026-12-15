"use client";

import Link from "next/link";
import { Copy, ExternalLink, X } from "lucide-react";
import type { LogRecord } from "@/features/logs";
import { SeverityBadge } from "@/components/ui/SeverityBadge";

interface LogDetailsDrawerProps {
  log: LogRecord | null;
  copied: boolean;
  onCopy: (log: LogRecord) => void;
  onClose: () => void;
}

export function LogDetailsDrawer({ log, copied, onCopy, onClose }: LogDetailsDrawerProps) {
  if (!log) return null;

  const rawText = JSON.stringify(log.raw, null, 2);

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/45" role="dialog" aria-modal="true" aria-labelledby="log-details-title">
      <button className="flex-1 cursor-default" aria-label="Close log details" onClick={onClose} />
      <aside className="h-full w-full max-w-xl bg-surface border-l border-border  flex flex-col">
        <div className="pane-header px-4 py-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-sans text-[10px] font-bold tracking-wider text-text-muted">LOG DETAILS</p>
            <h2 id="log-details-title" className="mt-1 font-mono text-sm font-bold text-foreground break-all">
              {log.id}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 border border-border bg-surface hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2ac4c0] flex items-center justify-center rounded"
            aria-label="Close log details"
          >
            <X className="w-4 h-4 text-foreground" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-4">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Detail label="Timestamp" value={log.timestamp} />
            <div className="border border-border bg-background p-3">
              <dt className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">Level</dt>
              <dd className="mt-2"><SeverityBadge severity={log.level} /></dd>
            </div>
            <Detail label="Source" value={log.source} />
            <Detail label="Application" value={log.application} />
            <Detail label="Event" value={log.event} />
            <Detail label="Message" value={log.message} wide />
          </dl>

          <section className="border border-border bg-background overflow-hidden">
            <div className="px-3 py-2 border-b border-border flex items-center justify-between gap-3">
              <h3 className="font-sans text-xs font-bold tracking-wider text-foreground">RAW LOG</h3>
              <span className="font-sans text-[10px] text-text-muted">TEXT/JSON SAFE VIEW</span>
            </div>
            <pre className="max-h-72 overflow-auto p-3 whitespace-pre font-mono text-[12px] leading-6 text-foreground">
              {rawText}
            </pre>
          </section>

          <section className="border border-border bg-background p-3">
            <h3 className="font-sans text-xs font-bold tracking-wider text-foreground">ENTITY TIMELINE</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {typeof log.raw.user_identifier === "string" && log.raw.user_identifier ? <Link href={`/forensics?user=${encodeURIComponent(log.raw.user_identifier)}`} className="border border-border px-3 py-1.5 text-xs text-accent hover:border-accent">User: {log.raw.user_identifier}</Link> : null}
              {typeof log.raw.ip_address === "string" && log.raw.ip_address ? <Link href={`/forensics?ip=${encodeURIComponent(log.raw.ip_address)}`} className="border border-border px-3 py-1.5 text-xs text-accent hover:border-accent">IP: {log.raw.ip_address}</Link> : null}
            </div>
          </section>

          {(log.relatedForensicsId || log.relatedIncidentId) && (
            <section className="border border-border bg-background p-3">
              <h3 className="font-sans text-xs font-bold tracking-wider text-foreground">RELATED CONTEXT</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {log.relatedForensicsId ? (
                  <Link
                    href={`/forensics?eventId=${encodeURIComponent(log.relatedForensicsId)}`}
                    className="inline-flex items-center gap-1.5 border border-border bg-surface px-3 py-1.5 font-sans text-[11px] text-accent hover:border-accent rounded"
                  >
                    Forensics {log.relatedForensicsId}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                ) : null}
                {log.relatedIncidentId ? (
                  <Link
                    href="/incidents"
                    className="inline-flex items-center gap-1.5 border border-border bg-surface px-3 py-1.5 font-sans text-[11px] text-severity-low hover:border-accent rounded"
                  >
                    Incident {log.relatedIncidentId}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                ) : null}
              </div>
            </section>
          )}
        </div>

        <div className="pane-header p-3 border-t border-border">
          <button
            type="button"
            onClick={() => onCopy(log)}
            className="w-full bg-accent text-[#14171a] font-sans font-bold text-xs py-2 rounded transition-all hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2ac4c0] hud-glow flex items-center justify-center gap-2"
          >
            <Copy className="w-4 h-4" />
            {copied ? "LOG COPIED" : "COPY RAW LOG"}
          </button>
        </div>
      </aside>
    </div>
  );
}

function Detail({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={`border border-border bg-background p-3 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className="mt-2 break-words font-sans text-[11px] text-foreground">{value}</dd>
    </div>
  );
}
