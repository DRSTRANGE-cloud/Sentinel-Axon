"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { apiBlob } from "@/lib/api-client";
import { formatIstTimestamp } from "@/lib/time";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  fetchIncident,
  fetchInvestigation,
  startInvestigation,
  updateIncidentStatus,
  type IncidentSummary,
  type Investigation,
} from "../api";

const STAGE_ORDER = ["log_analysis", "threat_investigation", "response_recommendation"] as const;

const STAGE_LABELS: Record<string, string> = {
  log_analysis: "Log Analysis",
  threat_investigation: "Threat Investigation",
  response_recommendation: "Response Recommendations",
};

function renderStageSummary(name: string, output: Record<string, unknown> | undefined) {
  if (!output) return <p className="mt-2 text-xs text-text-muted">Not available yet.</p>;

  if (name === "log_analysis") {
    const signals = Array.isArray(output.signals) ? (output.signals as Array<Record<string, unknown>>) : [];
    const anomalies = Array.isArray(output.anomalies)
      ? output.anomalies.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [];
    return (
      <div className="mt-2 space-y-2 text-xs">
        {signals.length ? (
          <ul className="space-y-2">
            {signals.map((signal, idx) => {
              const eventIds = Array.isArray(signal.event_ids) ? signal.event_ids : [];
              const users = Array.isArray(signal.users) ? signal.users.map(String) : [];
              const ips = Array.isArray(signal.ips) ? signal.ips.map(String) : [];
              return (
                <li key={idx} className="border border-border bg-background p-2 space-y-1">
                  <p className="text-foreground">{String(signal.description ?? "Signal")}</p>
                  <p className="text-[11px] text-text-muted">
                    {eventIds.length} event(s)
                    {users.length ? ` · Users: ${users.join(", ")}` : ""}
                    {ips.length ? ` · IPs: ${ips.join(", ")}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-text-muted">No signals flagged.</p>
        )}
        {anomalies.length ? (
          <div>
            <p className="font-medium text-text-muted">Anomalies</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5 text-foreground">
              {anomalies.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  }

  if (name === "threat_investigation") {
    const supported = output.threat_supported;
    const missing = Array.isArray(output.missing_evidence) ? output.missing_evidence.map(String) : [];
    return (
      <div className="mt-2 space-y-2 text-xs">
        <div className="flex flex-wrap gap-1.5">
          <span className={`border px-1.5 py-0.5 text-[10px] font-semibold ${supported ? "border-severity-critical/50 text-severity-critical" : "border-severity-medium/50 text-severity-medium"}`}>
            {supported === true ? "Threat supported" : supported === false ? "Not supported" : "Indeterminate"}
          </span>
          <span className="border border-border px-1.5 py-0.5 text-[10px] text-text-muted">
            Confidence: {String(output.confidence ?? "n/a")}
          </span>
          <span className="border border-border px-1.5 py-0.5 text-[10px] text-text-muted">
            Evidence: {String(output.evidence_strength ?? "n/a")}
          </span>
        </div>
        {output.hypothesis ? (
          <div>
            <p className="font-medium text-text-muted">Hypothesis</p>
            <p className="mt-0.5 text-foreground">{String(output.hypothesis)}</p>
          </div>
        ) : null}
        {output.narrative ? (
          <div>
            <p className="font-medium text-text-muted">Narrative</p>
            <p className="mt-0.5 text-foreground leading-5">{String(output.narrative)}</p>
          </div>
        ) : null}
        {missing.length ? (
          <div>
            <p className="font-medium text-text-muted">Missing evidence</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5 text-text-muted">
              {missing.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  }

  const recs = Array.isArray(output.recommendations) ? (output.recommendations as Array<Record<string, unknown>>) : [];
  return (
    <div className="mt-2 space-y-2 text-xs">
      <p className="text-text-muted">{recs.length} recommendation(s) generated (not executed).</p>
      {recs.length ? (
        <ul className="space-y-1.5">
          {recs.slice(0, 4).map((rec, idx) => (
            <li key={idx} className="border border-border bg-background p-2">
              <span className="text-[10px] font-semibold uppercase text-agent">{String(rec.priority ?? "advice")}</span>
              <p className="mt-0.5 text-foreground">{String(rec.action ?? "")}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function IncidentDetail({ id }: { id: string }) {
  const [incident, setIncident] = useState<IncidentSummary | null>(null);
  const [investigation, setInvestigation] = useState<Investigation | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const activeRunRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const loadTicketRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadTicketRef.current += 1;
    };
  }, []);

  const load = useCallback(async () => {
    const ticket = ++loadTicketRef.current;
    setLoading(true);
    try {
      const [incidentData, investigationData] = await Promise.all([
        fetchIncident(id),
        fetchInvestigation(id),
      ]);
      if (!mountedRef.current || ticket !== loadTicketRef.current) return;
      setIncident(incidentData);
      setInvestigation(investigationData);
      activeRunRef.current = investigationData.run_id;
      setLoadError("");
    } catch (e) {
      if (!mountedRef.current || ticket !== loadTicketRef.current) return;
      setLoadError(e instanceof Error ? e.message : "Unable to load incident.");
    } finally {
      if (mountedRef.current && ticket === loadTicketRef.current) {
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    let live = true;
    Promise.all([fetchIncident(id), fetchInvestigation(id)])
      .then(([incidentData, investigationData]) => {
        if (!live) return;
        setIncident(incidentData);
        setInvestigation(investigationData);
        activeRunRef.current = investigationData.run_id;
        setLoadError("");
      })
      .catch((reason: unknown) => {
        if (live) setLoadError(reason instanceof Error ? reason.message : "Unable to load incident.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [id]);

  const running = Boolean(investigation && Object.values(investigation.stages).some((stage) => stage.status === "running"));
  const hasFailed = Boolean(investigation && Object.values(investigation.stages).some((stage) => stage.status === "failed"));
  const allSucceeded = Boolean(
    investigation?.run_id && STAGE_ORDER.every((stage) => investigation.stages[stage]?.status === "succeeded")
  );

  useEffect(() => {
    if (!running || !investigation?.run_id) return;
    const expectedRunId = investigation.run_id;
    let live = true;
    let inFlight = false;
    const poll = () => {
      if (document.hidden || inFlight) return;
      inFlight = true;
      fetchInvestigation(id)
        .then((latest) => {
          if (live && activeRunRef.current === expectedRunId && latest.run_id === expectedRunId) {
            setInvestigation(latest);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    const timer = window.setInterval(poll, 2000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [id, running, investigation?.run_id]);

  async function investigate(force = false) {
    setBusy(true);
    setActionError("");
    try {
      const started = await startInvestigation(id, force);
      activeRunRef.current = started.run_id;
      const previousStages = !force && investigation ? investigation.stages : {};
      let runningMarked = false;
      const nextStages: Investigation["stages"] = {};
      for (const stageName of STAGE_ORDER) {
        const prevStage = previousStages[stageName];
        if (!runningMarked && prevStage?.status === "succeeded") {
          nextStages[stageName] = prevStage;
        } else if (!runningMarked) {
          runningMarked = true;
          nextStages[stageName] = { status: "running" };
        } else {
          nextStages[stageName] = { status: "not_started" };
        }
      }
      const pending: Investigation = {
        run_id: started.run_id,
        stages: nextStages,
        recommendations: [],
        mitre: [],
      };
      setInvestigation(pending);
      const latest = await fetchInvestigation(id);
      if (latest.run_id === started.run_id && activeRunRef.current === started.run_id) {
        setInvestigation(latest);
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not start investigation.");
    } finally {
      setBusy(false);
    }
  }

  async function statusChange(status: string) {
    if (!incident) return;
    setBusy(true);
    setActionError("");
    try {
      setIncident(await updateIncidentStatus(id, status));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not update incident.");
    } finally {
      setBusy(false);
    }
  }

  async function report() {
    setReportError("");
    try {
      const blob = await apiBlob(`/v1/incidents/${id}/report`, { method: "POST" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sentinel-incident-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setReportError(e instanceof Error ? e.message : "Could not generate report.");
    }
  }

  if (loading) return <Skeleton rows={9} />;
  if (loadError && !incident) return <ErrorState title="Incident failed to load" message={loadError} onRetry={load} />;
  if (!incident) return <EmptyState title="Incident not found" description="The backend did not return this incident." />;

  return (
    <div className="space-y-4">
      <Link href="/incidents" className="text-sm text-accent hover:underline">← Incidents</Link>

      <section className="pane flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0">
          <h2 className="break-words text-lg font-semibold">{incident.title}</h2>
          <p className="mt-1 break-all font-mono text-xs text-text-muted">{incident.subject || incident.application_id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SeverityBadge severity={incident.severity} />
          <div
            className="grid h-14 w-14 place-items-center rounded-full transition-[background] duration-700 motion-reduce:transition-none"
            style={{ background: `conic-gradient(var(--color-accent) ${incident.risk_score}%, var(--color-surface-raised) 0)` }}
            aria-label={`Risk score ${incident.risk_score} out of 100`}
          >
            <div className="grid h-11 w-11 place-items-center rounded-full bg-surface text-sm font-semibold">{incident.risk_score}</div>
          </div>
          <span className="text-xs text-text-muted">/ 100</span>
          <select
            aria-label="Incident status"
            value={incident.status || "open"}
            onChange={(e) => void statusChange(e.target.value)}
            disabled={busy}
            className="min-h-[40px] border border-border bg-background px-2 py-1 text-sm sm:min-h-0"
          >
            {["open", "investigating", "resolved", "false_positive"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </section>

      {incident.resolution_reason ? (
        <p className="text-xs text-text-muted">
          Resolved by {incident.resolution_reason === "analyst" ? "an analyst" : "the quiet-period rule"}.
        </p>
      ) : null}

      <section className="pane p-4">
        <h3 className="mb-3 font-semibold">Risk breakdown</h3>
        {incident.risk_breakdown?.length ? (
          <div className="space-y-2">
            {incident.risk_breakdown.map((item) => (
              <div key={item.rule_id} className="flex flex-wrap justify-between gap-2 border-t border-border py-2 text-sm">
                <span className="font-mono text-accent">{item.rule_id}</span>
                <span>{item.points} points · {(item.event_ids || []).length} event(s)</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-text-muted">No rule breakdown available.</p>
        )}
      </section>

      <section className="pane overflow-hidden">
        <h3 className="pane-header px-4 py-3 font-semibold">Attack timeline and evidence</h3>
        {incident.linked_events?.length ? (
          <div className="scroll-shadow-x overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr>
                  {["Time", "Event", "User", "IP", "Risk points", "Metadata"].map((h) => (
                    <th key={h} className="px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {incident.linked_events.map((event) => (
                  <tr key={event.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-2 font-mono">{formatIstTimestamp(event.created_at)}</td>
                    <td className="px-3 py-2">{event.event_type}</td>
                    <td className="px-3 py-2">
                      {event.user_identifier ? (
                        <Link className="text-accent underline" href={`/forensics?user=${encodeURIComponent(event.user_identifier)}`}>
                          {event.user_identifier}
                        </Link>
                      ) : "Not provided"}
                    </td>
                    <td className="px-3 py-2">
                      {event.ip_address ? (
                        <Link className="text-accent underline" href={`/forensics?ip=${encodeURIComponent(event.ip_address)}`}>
                          {event.ip_address}
                        </Link>
                      ) : "Not provided"}
                    </td>
                    <td className="px-3 py-2">{event.risk_points}</td>
                    <td className="max-w-xs truncate px-3 py-2 font-mono" title={JSON.stringify(event.event_metadata)}>
                      {JSON.stringify(event.event_metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-4 text-sm text-text-muted">No linked events available.</p>
        )}
      </section>

      <section className="pane p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">AI investigation</h3>
            <p className="mt-1 text-xs text-text-muted">
              Deterministic score: {incident.risk_score}/100 · AI confidence and evidence strength are separate.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {hasFailed ? (
              <button
                type="button"
                disabled={busy || running}
                onClick={() => void investigate(false)}
                className="min-h-[40px] bg-agent px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:min-h-9"
              >
                {running ? "Investigating…" : "Retry from failed stage"}
              </button>
            ) : allSucceeded ? (
              <button
                type="button"
                disabled={busy || running}
                onClick={() => void investigate(true)}
                className="min-h-[40px] border border-agent px-3 py-2 text-xs font-semibold text-agent transition-colors hover:bg-agent/10 disabled:opacity-50 sm:min-h-9"
              >
                {running ? "Investigating…" : "Re-run"}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || running}
                onClick={() => void investigate(false)}
                className="min-h-[40px] bg-agent px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:min-h-9"
              >
                {running ? "Investigating…" : "Investigate with AI"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void report()}
              className="min-h-[40px] border border-border px-3 py-2 text-xs transition-colors hover:border-accent sm:min-h-9"
            >
              Generate report
            </button>
          </div>
        </div>

        {reportError ? <ErrorState title="Report failed" message={reportError} onRetry={() => void report()} /> : null}
        {actionError ? (
          <div role="alert" className="flex items-start justify-between gap-3 border border-severity-critical/50 bg-background p-3 text-xs text-severity-critical">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError("")}
              aria-label="Dismiss error"
              className="text-text-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {investigation?.stages?.threat_investigation?.output?.threat_supported === false ? (
          <p className="border border-severity-medium/60 p-3 text-xs text-severity-medium">
            AI did not support the threat hypothesis. The deterministic incident and score remain recorded.
          </p>
        ) : null}

        {!investigation?.run_id ? (
          <p className="text-sm text-text-muted">Not investigated yet.</p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-3">
            {STAGE_ORDER.map((name) => {
              const stage = investigation.stages[name];
              const status = stage?.status || "not_started";
              return (
                <article key={name} className="border border-border p-3 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">{STAGE_LABELS[name]}</h4>
                    <span className="flex items-center gap-1.5 text-[11px] text-agent">
                      {status === "running" ? (
                        <span aria-label="Stage running" className="h-2 w-2 animate-pulse rounded-full bg-agent motion-reduce:animate-none" />
                      ) : null}
                      {status.replaceAll("_", " ")}
                    </span>
                  </div>
                  {stage?.error ? (
                    <p className="mt-2 border border-severity-critical/40 bg-background p-2 text-xs text-severity-critical">
                      {stage.error}
                    </p>
                  ) : null}
                  {renderStageSummary(name, stage?.output)}
                  {stage?.output ? (
                    <details className="mt-3 border-t border-border pt-2">
                      <summary className="cursor-pointer text-[11px] text-text-muted hover:text-foreground">
                        Raw JSON
                      </summary>
                      <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words bg-background p-2 font-mono text-[11px] text-foreground">
                        {JSON.stringify(stage.output, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                  {status === "succeeded" ? (
                    <p className="mt-auto pt-2 text-[10px] text-text-muted">
                      {stage.latency_ms ?? "—"} ms · {stage.usage?.total_tokens ?? "—"} tokens
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}

        {investigation?.mitre?.length ? (
          <div className="flex flex-wrap gap-2">
            {investigation.mitre.map((entry) => (
              <span key={entry.id} className="border border-agent px-2 py-1 text-xs text-agent">
                {entry.id} · {entry.name}
              </span>
            ))}
          </div>
        ) : null}

        {investigation?.recommendations?.length ? (
          <ul className="space-y-2">
            {investigation.recommendations.map((item, i) => (
              <li key={`${item.action}-${i}`} className="border border-border bg-background p-3 text-sm">
                <span className="text-xs text-agent">Recommended, not executed · {item.priority}</span>
                <p className="mt-1">{item.action}</p>
                <p className="mt-1 text-xs text-text-muted">{item.rationale}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
