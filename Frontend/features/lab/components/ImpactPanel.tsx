"use client";

import { Loader2 } from "lucide-react";
import type { ImpactRow } from "../types";

const roleBadge: Record<string, string> = {
  critical: "border-severity-critical/50 bg-severity-critical/10 text-severity-critical",
  "tunes severity": "border-severity-medium/50 bg-severity-medium/10 text-severity-medium",
  "no effect in this library": "border-border bg-background/40 text-text-muted",
};

interface ImpactPanelProps {
  rows: ImpactRow[] | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
}

export function ImpactPanel({ rows, loading, error, onRetry }: ImpactPanelProps) {
  const maxEvents = Math.max(1, ...(rows?.map((r) => r.events_affected) ?? [1]));
  const maxPoints = Math.max(1, ...(rows?.map((r) => r.points_contributed) ?? [1]));

  return (
    <section className="pane" aria-label="Rule impact analysis" data-tour="lab-impact">
      <div className="pane-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold">Rule impact (sandbox config)</h2>
          <p className="text-[11px] text-text-muted">
            Disables each enabled rule one at a time against your current sandbox configuration. Read-only.
          </p>
        </div>
        {loading ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent">
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            Analyzing…
          </span>
        ) : null}
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised/30 px-4 py-2.5 text-xs text-severity-high">
          <span>Impact analysis failed: {error}</span>
          <button type="button" onClick={onRetry} className="font-semibold underline">
            Retry
          </button>
        </div>
      ) : null}

      {rows ? (
        <div className={`scroll-shadow-x overflow-x-auto transition-opacity ${loading ? "opacity-75" : "opacity-100"}`}>
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-border bg-[#0f1318] text-[10px] font-bold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-3 py-2">Rule</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Attacks missed if disabled</th>
                <th className="px-3 py-2">False alarms removed if disabled</th>
                <th className="px-3 py-2">Severity lowered if disabled</th>
                <th className="px-3 py-2 text-right">Events affected</th>
                <th className="px-3 py-2 text-right">Points contributed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252b32]">
              {rows.map((row) => {
                const eventsPct = row.events_affected > 0 ? Math.max(4, Math.round((row.events_affected / maxEvents) * 100)) : 0;
                const pointsPct = row.points_contributed > 0 ? Math.max(4, Math.round((row.points_contributed / maxPoints) * 100)) : 0;

                return (
                  <tr
                    key={row.rule_id}
                    className={`align-middle transition-colors hover:bg-surface-raised ${row.already_disabled ? "bg-surface-raised/30 opacity-65" : ""}`}
                  >
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="font-mono font-semibold text-accent">{row.rule_id}</span>{" "}
                      <span className="text-foreground">{row.name}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {row.already_disabled ? (
                        <span className="inline-flex rounded-sm border border-dashed border-border bg-background/40 px-1.5 py-0.5 text-[10px] font-semibold text-text-muted">
                          Disabled in sandbox
                        </span>
                      ) : !row.fires_in_library ? (
                        <span className="inline-flex rounded-sm border border-border/70 bg-background/30 px-1.5 py-0.5 text-[10px] text-text-muted">
                          Never fires in this library
                        </span>
                      ) : (
                        <span
                          className={`inline-flex rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${roleBadge[row.role] ?? roleBadge["no effect in this library"]}`}
                        >
                          {row.role}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {row.already_disabled ? "—" : row.malicious_missed.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {row.already_disabled ? "—" : row.false_positives_removed.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {row.already_disabled ? "—" : row.severity_lowered.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <div className="hidden h-1.5 w-14 bg-border sm:block">
                          <div className="h-full bg-accent/65" style={{ width: `${eventsPct}%` }} />
                        </div>
                        <span className="w-7 text-right font-mono text-text-muted">{row.events_affected}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <div className="hidden h-1.5 w-14 bg-border sm:block">
                          <div className="h-full bg-accent" style={{ width: `${pointsPct}%` }} />
                        </div>
                        <span className="w-8 text-right font-mono text-foreground">{row.points_contributed}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-border bg-surface-raised/40 px-4 py-2 text-[11px] text-text-muted">
            &quot;Never fires in this library&quot; means no authored scenario triggers that rule under your current settings; it does not mean the rule is unnecessary in production.
          </p>
        </div>
      ) : !error ? (
        <div className="px-4 py-4 text-xs text-text-muted">Waiting for evaluation results…</div>
      ) : null}
    </section>
  );
}
