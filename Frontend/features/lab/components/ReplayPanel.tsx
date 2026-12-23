"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { ErrorState } from "@/components/ui/ErrorState";
import { listIncidents, replayIncident, type IncidentOption } from "../api";
import type { OverridesPayload, Outcome, ReplayResponse } from "../types";

function Result({ label, outcome, experimental = false }: { label: string; outcome: Outcome; experimental?: boolean }) {
  return (
    <div className={`border px-3 py-2.5 ${experimental ? "border-severity-medium/50 bg-severity-medium/5" : "border-border bg-background/40"}`}>
      <div className="text-[11px] text-text-muted">{label}</div>
      <div className="mt-1 flex items-center gap-2">
        {outcome.detected ? (
          <SeverityBadge severity={outcome.severity ?? "UNKNOWN"} />
        ) : (
          <span className="text-xs text-text-muted">No incident</span>
        )}
        <span className="font-mono text-lg font-semibold">{outcome.score}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {outcome.rules.length ? (
          outcome.rules.map((rule) => (
            <span key={rule.rule_id} className="border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px]">
              {rule.rule_id} +{rule.points}
            </span>
          ))
        ) : (
          <span className="text-[11px] text-text-muted">No rules fired</span>
        )}
      </div>
    </div>
  );
}

export function ReplayPanel({
  overrides,
  applicationId,
  applicationName,
}: {
  overrides: OverridesPayload | null;
  applicationId?: string;
  applicationName?: string;
}) {
  const [options, setOptions] = useState<IncidentOption[] | null>(null);
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<ReplayResponse | null>(null);
  const [listError, setListError] = useState("");
  const [replayError, setReplayError] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingReplay, setLoadingReplay] = useState(false);

  const listTicketRef = useRef(0);
  const replayTicketRef = useRef(0);

  const fetchList = useCallback(() => {
    const ticket = ++listTicketRef.current;
    replayTicketRef.current += 1;
    setLoadingList(true);
    setListError("");
    setReplayError("");
    setSelected("");
    setResult(null);
    setOptions(null);

    listIncidents(applicationId)
      .then((response) => {
        if (ticket !== listTicketRef.current) return;
        setOptions(response.incidents);
      })
      .catch((reason: unknown) => {
        if (ticket !== listTicketRef.current) return;
        setListError(reason instanceof Error ? reason.message : "Unable to load incidents.");
      })
      .finally(() => {
        if (ticket === listTicketRef.current) setLoadingList(false);
      });
  }, [applicationId]);

  useEffect(() => {
    const ticket = ++listTicketRef.current;
    let active = true;
    listIncidents(applicationId)
      .then((response) => {
        if (!active || ticket !== listTicketRef.current) return;
        setOptions(response.incidents);
        setListError("");
      })
      .catch((reason: unknown) => {
        if (!active || ticket !== listTicketRef.current) return;
        setListError(reason instanceof Error ? reason.message : "Unable to load incidents.");
      })
      .finally(() => {
        if (active && ticket === listTicketRef.current) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [applicationId]);

  function run() {
    if (!selected) return;
    const ticket = ++replayTicketRef.current;
    setLoadingReplay(true);
    setReplayError("");
    replayIncident(selected, overrides)
      .then((response) => {
        if (ticket !== replayTicketRef.current) return;
        setResult(response);
        setReplayError("");
      })
      .catch((reason: unknown) => {
        if (ticket !== replayTicketRef.current) return;
        setReplayError(reason instanceof Error ? reason.message : "Replay failed.");
      })
      .finally(() => {
        if (ticket === replayTicketRef.current) setLoadingReplay(false);
      });
  }

  return (
    <section className="overflow-hidden" aria-label="Replay a real incident">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-text-muted">
        <span>Re-run one stored incident&apos;s evidence under your sandbox rules. Read-only: the incident is never modified.</span>
        <span className="rounded-sm border border-border bg-background px-2 py-0.5">
          Scope: <strong className="text-foreground">{applicationName || "All applications"}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 p-3">
        <label htmlFor="replay-incident" className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          Incident
        </label>
        <select
          id="replay-incident"
          value={selected}
          onChange={(event) => {
            setSelected(event.target.value);
            setResult(null);
            setReplayError("");
          }}
          disabled={loadingList || !options?.length}
          className="min-h-[40px] min-w-0 w-full border border-border bg-background px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60 sm:min-h-0 sm:min-w-64 sm:flex-1"
        >
          <option value="">
            {loadingList
              ? "Loading incidents…"
              : options?.length
                ? "Choose an incident"
                : applicationName
                  ? `No incidents for ${applicationName}`
                  : "No incidents yet"}
          </option>
          {options?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.severity} {item.risk_score} — {item.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={run}
          disabled={!selected || loadingReplay || loadingList}
          className="min-h-[40px] border border-border bg-background px-3 py-1.5 text-xs font-semibold text-accent enabled:hover:border-accent disabled:cursor-not-allowed disabled:text-text-muted sm:min-h-0"
        >
          {loadingReplay ? "Replaying…" : "Replay"}
        </button>
      </div>

      {listError ? (
        <div className="px-3 pb-3">
          <ErrorState title="Could not load incidents" message={listError} onRetry={fetchList} />
        </div>
      ) : null}
      {replayError ? (
        <div className="px-3 pb-3">
          <ErrorState title="Replay failed" message={replayError} onRetry={run} />
        </div>
      ) : null}

      {result ? (
        <div className="space-y-2 border-t border-border p-3">
          <div className="grid gap-2 md:grid-cols-3">
            <div className="border border-border bg-background/40 px-3 py-2.5">
              <div className="text-[11px] text-text-muted">Stored incident</div>
              <div className="mt-1 flex items-center gap-2">
                <SeverityBadge severity={result.incident.stored_severity} />
                <span className="font-mono text-lg font-semibold">{result.incident.stored_score}</span>
              </div>
              <div className="mt-1 text-[11px] text-text-muted">{result.incident.event_count} linked events</div>
            </div>
            <Result label="Replay · as deployed" outcome={result.baseline} />
            {result.modified ? (
              <Result label="Replay · sandbox (not applied)" outcome={result.modified} experimental />
            ) : (
              <div className="flex items-center border border-dashed border-border px-3 py-2.5 text-xs text-text-muted">
                Edit a rule on the left to compare sandbox scoring against this incident.
              </div>
            )}
          </div>
          <p className="text-[11px] text-text-muted">
            {result.baseline_matches_stored
              ? "The deployed-rules replay reproduces the stored score. "
              : "The replay score differs from the stored one. "}
            {result.note}
          </p>
        </div>
      ) : null}
    </section>
  );
}
