"use client";

import { useEffect, useState } from "react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { ErrorState } from "@/components/ui/ErrorState";
import { listIncidents, replayIncident, type IncidentOption } from "../api";
import type { OverridesPayload, Outcome, ReplayResponse } from "../types";

function Result({ label, outcome }: { label: string; outcome: Outcome }) {
  return (
    <div className="border border-border px-3 py-2">
      <div className="text-xs text-text-muted">{label}</div>
      <div className="mt-1 flex items-center gap-2">
        {outcome.detected ? <SeverityBadge severity={outcome.severity ?? "UNKNOWN"} /> : <span className="text-sm text-text-muted">No incident</span>}
        <span className="font-mono text-lg">{outcome.score}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {outcome.rules.map((rule) => <span key={rule.rule_id} className="border border-border px-1.5 py-0.5 font-mono text-xs">{rule.rule_id} +{rule.points}</span>)}
      </div>
    </div>
  );
}

export function ReplayPanel({ overrides }: { overrides: OverridesPayload | null }) {
  const [options, setOptions] = useState<IncidentOption[] | null>(null);
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<ReplayResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    listIncidents()
      .then((response) => active && setOptions(response.incidents))
      .catch((reason: Error) => active && setError(reason.message));
    return () => {
      active = false;
    };
  }, []);

  function run() {
    if (!selected) return;
    setLoading(true);
    replayIncident(selected, overrides)
      .then((response) => {
        setResult(response);
        setError("");
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }

  return (
    <section className="pane" aria-label="Replay a real incident">
      <div className="pane-header px-3 py-2">
        <h2 className="text-sm font-semibold">Replay a real incident</h2>
        <p className="text-xs text-text-muted">Re-run one stored incident&apos;s evidence under your settings. Read-only: the incident is not changed.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 p-3">
        <label htmlFor="replay-incident" className="text-sm">Incident</label>
        <select id="replay-incident" value={selected} onChange={(event) => setSelected(event.target.value)} className="min-w-64 border border-border bg-background px-2 py-1.5 text-sm">
          <option value="">{options === null ? "Loading..." : options.length ? "Choose an incident" : "No incidents yet"}</option>
          {options?.map((item) => <option key={item.id} value={item.id}>{item.severity} {item.risk_score} - {item.title}</option>)}
        </select>
        <button type="button" onClick={run} disabled={!selected || loading} className="border border-border px-3 py-1.5 text-sm text-accent enabled:hover:border-accent disabled:text-text-muted">
          {loading ? "Replaying..." : "Replay"}
        </button>
      </div>
      {error ? <div className="px-3 pb-3"><ErrorState title="Replay failed" message={error} onRetry={run} /></div> : null}
      {result ? (
        <div className="space-y-2 px-3 pb-3">
          <div className="grid gap-2 md:grid-cols-3">
            <div className="border border-border px-3 py-2">
              <div className="text-xs text-text-muted">Stored incident</div>
              <div className="mt-1 flex items-center gap-2"><SeverityBadge severity={result.incident.stored_severity} /><span className="font-mono text-lg">{result.incident.stored_score}</span></div>
              <div className="mt-1 text-xs text-text-muted">{result.incident.event_count} linked events</div>
            </div>
            <Result label="Replay, as deployed" outcome={result.baseline} />
            {result.modified ? <Result label="Replay, your settings" outcome={result.modified} /> : <div className="border border-border px-3 py-2 text-sm text-text-muted">Change a rule on the left to see the difference.</div>}
          </div>
          <p className="text-xs text-text-muted">
            {result.baseline_matches_stored ? "The deployed-rules replay reproduces the stored score. " : "The replay score differs from the stored one. "}
            {result.note}
          </p>
        </div>
      ) : null}
    </section>
  );
}
