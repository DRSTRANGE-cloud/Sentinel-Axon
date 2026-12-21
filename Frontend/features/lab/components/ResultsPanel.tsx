"use client";

import { Fragment, useState } from "react";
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

function Stat({ label, base, now, higherIsBetter, format = (value: number | null) => String(value ?? "n/a") }: {
  label: string;
  base: number | null;
  now: number | null;
  higherIsBetter: boolean;
  format?: (value: number | null) => string;
}) {
  const moved = now !== null && base !== null && now !== base;
  const better = moved && (higherIsBetter ? now! > base! : now! < base!);
  return (
    <div className="pane px-3 py-2">
      <div className="text-xs text-text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="font-mono text-xl">{format(now)}</span>
        {moved ? (
          <span className={`text-xs ${better ? "text-severity-low" : "text-severity-high"}`}>
            {better ? "better" : "worse"} than {format(base)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function MetricsBar({ baseline, modified }: { baseline: Metrics; modified: Metrics | null }) {
  const now = modified ?? baseline;
  return (
    <section aria-label="Detection quality" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Attacks caught (recall)" base={baseline.recall} now={now.recall} higherIsBetter format={pct} />
      <Stat label="Alerts that were real (precision)" base={baseline.precision} now={now.precision} higherIsBetter format={pct} />
      <Stat label="Attacks missed" base={baseline.false_negatives} now={now.false_negatives} higherIsBetter={false} />
      <Stat label="False alarms" base={baseline.false_positives} now={now.false_positives} higherIsBetter={false} />
    </section>
  );
}

function verdict(run: ScenarioRun, outcome: Outcome) {
  if (run.label === "malicious") return outcome.detected ? { text: "Caught", tone: "text-severity-low" } : { text: "Missed", tone: "text-severity-critical" };
  if (run.label === "benign") return outcome.detected ? { text: "False alarm", tone: "text-severity-high" } : { text: "Quiet (correct)", tone: "text-severity-low" };
  return { text: outcome.detected ? "Raised an incident" : "No incident", tone: "text-text-muted" };
}

function OutcomeCell({ outcome }: { outcome: Outcome }) {
  if (!outcome.detected) return <span className="text-text-muted">No incident</span>;
  return (
    <div className="flex items-center gap-2">
      <SeverityBadge severity={outcome.severity ?? "UNKNOWN"} />
      <span className="font-mono">{outcome.score}</span>
      <span aria-hidden className="h-1.5 w-16 bg-border"><span className={`block h-full ${barColor[outcome.severity ?? ""] ?? "bg-accent"}`} style={{ width: `${Math.min(100, outcome.score)}%` }} /></span>
    </div>
  );
}

function Timeline({ outcome }: { outcome: Outcome }) {
  return (
    <table className="w-full min-w-[560px] text-xs">
      <thead>
        <tr className="text-left text-text-muted">
          {["Time", "Event", "Account", "IP", "Rules that fired"].map((name) => <th key={name} className="px-3 py-1 font-normal">{name}</th>)}
        </tr>
      </thead>
      <tbody>
        {outcome.timeline.map((event) => (
          <tr key={event.index} className="border-t border-border align-top">
            <td className="px-3 py-1 font-mono">{offset(event.offset_seconds)}</td>
            <td className="px-3 py-1 font-mono">{event.event_type}</td>
            <td className="px-3 py-1 font-mono">{event.user ?? "-"}</td>
            <td className="px-3 py-1 font-mono">{event.ip ?? "-"}</td>
            <td className="px-3 py-1">
              {event.fired.length ? event.fired.map((rule) => (
                <span key={rule.rule_id} className="mr-1 inline-block border border-border px-1.5 py-0.5 font-mono">{rule.rule_id} +{rule.points}</span>
              )) : <span className="text-text-muted">none</span>}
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
    <div className="space-y-4" aria-busy={running}>
      <MetricsBar baseline={data.baseline.metrics} modified={data.modified?.metrics ?? null} />
      <section className="pane overflow-x-auto" aria-label="Scenario results">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="pane-header">
            <tr>
              <th className="px-3 py-2">Scenario</th>
              <th className="px-3 py-2">As deployed</th>
              <th className="px-3 py-2">{tuned ? "Your settings" : "Your settings (unchanged)"}</th>
              <th className="px-3 py-2">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {data.baseline.scenarios.map((base, index) => {
              const now = data.modified?.scenarios[index] ?? base;
              const view = verdict(base, now);
              const expanded = open === base.id;
              return (
                <Fragment key={base.id}>
                  <tr className="border-t border-border align-top">
                    <td className="px-3 py-2">
                      <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : base.id)} className="text-left hover:text-accent">
                        <span className="font-medium">{base.name}</span>
                        <span className="ml-2 border border-border px-1.5 py-0.5 text-xs text-text-muted">{base.label}</span>
                      </button>
                      <p className="mt-1 max-w-md text-xs text-text-muted">{base.description}</p>
                      {base.known_limitation ? <p className="mt-1 max-w-md text-xs text-severity-medium">{base.known_limitation}</p> : null}
                    </td>
                    <td className="px-3 py-2"><OutcomeCell outcome={base} /></td>
                    <td className="px-3 py-2"><OutcomeCell outcome={now} /></td>
                    <td className={`px-3 py-2 font-medium ${view.tone}`}>{view.text}</td>
                  </tr>
                  {expanded ? (
                    <tr className="border-t border-border bg-surface-raised">
                      <td colSpan={4} className="overflow-x-auto px-0 py-2"><Timeline outcome={now} /></td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-text-muted">
        Results measure the rules against {data.baseline.metrics.scored_scenarios} scenarios written by us ({data.baseline.metrics.excluded_observe_only} observe-only scenarios are not scored). They show how the rules behave, not real-world accuracy.
      </p>
    </div>
  );
}
