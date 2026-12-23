"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import type { Metrics, Outcome, ScenarioRun, SimulateResponse } from "../types";

const barColor: Record<string, string> = {
  LOW: "bg-severity-low",
  MEDIUM: "bg-severity-medium",
  HIGH: "bg-severity-high",
  CRITICAL: "bg-severity-critical",
};

function offset(seconds: number) {
  return `+${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function pct(value: number | null) {
  return value === null ? "n/a" : `${Math.round(value * 100)}%`;
}

function Stat({
  label,
  hint,
  base,
  now,
  higherIsBetter,
  format = (value: number | null) => String(value ?? "n/a"),
}: {
  label: string;
  hint: string;
  base: number | null;
  now: number | null;
  higherIsBetter: boolean;
  format?: (value: number | null) => string;
}) {
  const moved = now !== null && base !== null && now !== base;
  const better = moved && (higherIsBetter ? now! > base! : now! < base!);
  return (
    <div className="pane px-3 py-2.5">
      <div className="text-[11px] font-medium text-foreground">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-2">
        <span className="font-mono text-xl font-semibold text-foreground">{format(now)}</span>
        {moved ? (
          <span className={`text-[11px] font-semibold ${better ? "text-severity-low" : "text-severity-high"}`}>
            {better ? "better" : "worse"} (was {format(base)})
          </span>
        ) : null}
      </div>
      <div className="mt-0.5 text-[10px] text-text-muted">{hint}</div>
    </div>
  );
}

export function MetricsBar({ baseline, modified }: { baseline: Metrics; modified: Metrics | null }) {
  const now = modified ?? baseline;
  return (
    <section aria-label="Evaluation summary" data-tour="lab-metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat
        label="Detected (recall)"
        hint="Attack scenarios caught"
        base={baseline.recall}
        now={now.recall}
        higherIsBetter
        format={pct}
      />
      <Stat
        label="Precision"
        hint="Alerts that were real attacks"
        base={baseline.precision}
        now={now.precision}
        higherIsBetter
        format={pct}
      />
      <Stat
        label="Missed"
        hint="Attack scenarios missed"
        base={baseline.false_negatives}
        now={now.false_negatives}
        higherIsBetter={false}
      />
      <Stat
        label="False alarms"
        hint="Normal scenarios flagged"
        base={baseline.false_positives}
        now={now.false_positives}
        higherIsBetter={false}
      />
    </section>
  );
}

function verdict(run: ScenarioRun, outcome: Outcome) {
  if (run.label === "malicious") {
    return outcome.detected
      ? { text: "Caught", tone: "text-severity-low" }
      : { text: "Missed", tone: "text-severity-critical" };
  }
  if (run.label === "benign") {
    return outcome.detected
      ? { text: "False alarm", tone: "text-severity-high" }
      : { text: "Quiet (correct)", tone: "text-severity-low" };
  }
  return { text: outcome.detected ? "Alert raised" : "No alert", tone: "text-text-muted" };
}

function OutcomeCell({ outcome }: { outcome: Outcome }) {
  if (!outcome.detected) return <span className="text-xs text-text-muted">No incident</span>;
  return (
    <div className="flex items-center gap-2">
      <SeverityBadge severity={outcome.severity ?? "UNKNOWN"} />
      <span className="font-mono text-xs font-semibold">{outcome.score}</span>
      <span aria-hidden className="hidden h-1.5 w-12 bg-border sm:block">
        <span
          className={`block h-full ${barColor[outcome.severity ?? ""] ?? "bg-accent"}`}
          style={{ width: `${Math.min(100, outcome.score)}%` }}
        />
      </span>
    </div>
  );
}

function Timeline({ outcome }: { outcome: Outcome }) {
  return (
    <table className="w-full min-w-[600px] text-xs">
      <thead>
        <tr className="text-left text-[10px] uppercase tracking-wider text-text-muted">
          {["Offset", "Event", "User", "IP", "Rules fired"].map((name) => (
            <th key={name} className="px-3 py-1.5 font-semibold">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {outcome.timeline.map((event) => (
          <tr key={event.index} className="border-t border-border/70 align-top">
            <td className="px-3 py-1.5 font-mono text-text-muted">{offset(event.offset_seconds)}</td>
            <td className="px-3 py-1.5 font-mono text-foreground">{event.event_type}</td>
            <td className="px-3 py-1.5 font-mono text-text-muted">{event.user ?? "—"}</td>
            <td className="px-3 py-1.5 font-mono text-text-muted">{event.ip ?? "—"}</td>
            <td className="px-3 py-1.5">
              {event.fired.length ? (
                event.fired.map((rule) => (
                  <span key={rule.rule_id} className="mr-1 inline-block rounded-sm border border-border bg-background px-1.5 py-0.5 font-mono">
                    {rule.rule_id} +{rule.points}
                  </span>
                ))
              ) : (
                <span className="text-text-muted">none</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ResultsPanel({ data, running }: { data: SimulateResponse; running: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const tuned = data.modified !== null;

  return (
    <div className="space-y-3" aria-busy={running} data-tour="lab-results">
      <section className="pane" aria-label="Scenario results">
        <div className="pane-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div>
            <h2 className="text-sm font-semibold">Scenario results</h2>
            <p className="text-[11px] text-text-muted">
              Click any scenario row to inspect its event timeline and fired rules.
            </p>
          </div>
          {running ? (
            <span className="text-[11px] font-semibold text-accent">Updating…</span>
          ) : data.changes.length > 0 ? (
            <span className="rounded-sm border border-severity-medium/50 bg-severity-medium/10 px-2 py-0.5 text-[11px] font-semibold text-severity-medium">
              {data.changes.length} {data.changes.length === 1 ? "scenario" : "scenarios"} changed
            </span>
          ) : (
            <span className="text-[11px] text-text-muted">Matches deployed rules</span>
          )}
        </div>

        <div className="scroll-shadow-x overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border bg-[#0f1318] text-[10px] font-bold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-4 py-2">Scenario</th>
                <th className="px-3 py-2">Deployed</th>
                <th className="px-3 py-2">{tuned ? "Sandbox" : "Sandbox (same)"}</th>
                <th className="px-4 py-2">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252b32]">
              {data.baseline.scenarios.map((base, index) => {
                const now = data.modified?.scenarios[index] ?? base;
                const view = verdict(base, now);
                const expanded = open === base.id;
                const deltaChanged = base.score !== now.score || base.detected !== now.detected;
                return (
                  <Fragment key={base.id}>
                    <tr className={`align-middle transition-colors ${deltaChanged ? "bg-severity-medium/5" : "bg-surface hover:bg-surface-raised"}`}>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setOpen(expanded ? null : base.id)}
                          className="flex items-start gap-2 text-left hover:text-accent"
                        >
                          {expanded ? (
                            <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                          ) : (
                            <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" />
                          )}
                          <span>
                            <span className="text-xs font-semibold text-foreground">{base.name}</span>
                            <span className="ml-2 rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-text-muted">
                              {base.label}
                            </span>
                          </span>
                        </button>
                        {expanded ? (
                          <div className="mt-1.5 max-w-lg pl-5 text-xs text-text-muted">
                            <p>{base.description}</p>
                            {base.known_limitation ? (
                              <p className="mt-1 text-severity-medium">{base.known_limitation}</p>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5">
                        <OutcomeCell outcome={base} />
                      </td>
                      <td className="px-3 py-2.5">
                        <OutcomeCell outcome={now} />
                      </td>
                      <td className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap ${view.tone}`}>
                        {view.text}
                      </td>
                    </tr>
                    {expanded ? (
                      <tr className="bg-surface-raised/60">
                        <td colSpan={4} className="scroll-shadow-x overflow-x-auto px-3 py-2">
                          <Timeline outcome={now} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-[11px] text-text-muted">
        <strong className="text-foreground">Caught</strong> = real attack flagged ·{" "}
        <strong className="text-foreground">Missed</strong> = attack not flagged ·{" "}
        <strong className="text-foreground">False alarm</strong> = normal traffic flagged ·{" "}
        <strong className="text-foreground">Quiet (correct)</strong> = normal traffic ignored.
        {" "}Evaluated on {data.baseline.metrics.scored_scenarios} authored scenarios ({data.baseline.metrics.excluded_observe_only} observe-only excluded); does not measure real-world accuracy.
      </p>
    </div>
  );
}
