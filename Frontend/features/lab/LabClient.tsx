"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, FlaskConical, HelpCircle, Loader2, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { useApplications } from "@/features/applications/hooks";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { getCatalog, simulate } from "./api";
import { AblationPanel } from "./components/AblationPanel";
import { LabTour } from "./components/LabTour";
import { ReplayPanel } from "./components/ReplayPanel";
import { ResultsPanel } from "./components/ResultsPanel";
import { RulePanel } from "./components/RulePanel";
import { countChanges, emptyEdits, toPayload } from "./overrides";
import { hasCompletedLabTour, markLabTourCompleted } from "./tutorial";
import type { Catalog, Edits, SimulateResponse } from "./types";

export default function LabClient() {
  const { applications, isLoading: appsLoading, error: appsError } = useApplications();
  const [selectedAppId, setSelectedAppId] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [edits, setEdits] = useState<Edits>(emptyEdits);
  const [data, setData] = useState<SimulateResponse | null>(null);
  const [error, setError] = useState("");
  const [simError, setSimError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [running, setRunning] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourKey, setTourKey] = useState(0);
  const latest = useRef(0);
  const manualController = useRef<AbortController | null>(null);

  const payload = useMemo(() => toPayload(edits), [edits]);
  const payloadKey = JSON.stringify(payload);
  const changeCount = countChanges(edits);

  const selectedApp = useMemo(
    () => applications.find((app) => app.id === selectedAppId) ?? null,
    [applications, selectedAppId]
  );
  const effectiveAppId = selectedApp?.id ?? "";

  const runEvaluation = useCallback((nextPayload: ReturnType<typeof toPayload>) => {
    manualController.current?.abort();
    const controller = new AbortController();
    manualController.current = controller;
    const ticket = ++latest.current;
    setRunning(true);
    setSimError("");
    simulate(nextPayload, controller.signal)
      .then((response) => {
        if (ticket !== latest.current) return;
        setData(response);
        setSimError("");
      })
      .catch((reason: unknown) => {
        if (ticket === latest.current && !(reason instanceof Error && reason.name === "AbortError")) {
          setSimError(reason instanceof Error ? reason.message : "Evaluation failed.");
        }
      })
      .finally(() => {
        if (ticket === latest.current) setRunning(false);
      });
  }, []);

  const fetchCatalog = useCallback(() => {
    return getCatalog({
      onRetry: (attempt, max) => {
        setStatusNotice(`Backend is waking up. Retrying (${attempt}/${max})…`);
      },
    })
      .then((response) => {
        setCatalog(response);
        setError("");
        setStatusNotice("");
      })
      .catch((reason: unknown) => {
        setStatusNotice("");
        setError(reason instanceof Error ? reason.message : "Unable to load Detection Lab catalog.");
      });
  }, []);

  useEffect(() => {
    let active = true;
    getCatalog({
      onRetry: (attempt, max) => {
        if (active) setStatusNotice(`Backend is waking up. Retrying (${attempt}/${max})…`);
      },
    })
      .then((response) => {
        if (!active) return;
        setCatalog(response);
        setError("");
        setStatusNotice("");
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setStatusNotice("");
        setError(reason instanceof Error ? reason.message : "Unable to load Detection Lab catalog.");
      });
    return () => {
      active = false;
    };
  }, []);

  // Re-evaluate scenarios automatically after edits settle; ignore superseded responses.
  useEffect(() => {
    if (!catalog) return;
    const ticket = ++latest.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setRunning(true);
      simulate(payload, controller.signal)
        .then((response) => {
          if (ticket !== latest.current) return;
          setData(response);
          setSimError("");
        })
        .catch((reason: unknown) => {
          if (ticket === latest.current && !(reason instanceof Error && reason.name === "AbortError")) {
            setSimError(reason instanceof Error ? reason.message : "Evaluation failed.");
          }
        })
        .finally(() => {
          if (ticket === latest.current) setRunning(false);
        });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // payloadKey captures payload by value so the effect runs only when edits change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, payloadKey]);

  // Open the guided tour softly on first visit only; never interrupt returning users.
  useEffect(() => {
    if (!catalog || hasCompletedLabTour()) return;
    const timer = window.setTimeout(() => setTourOpen(true), 250);
    return () => window.clearTimeout(timer);
  }, [catalog]);

  const retry = () => {
    setError("");
    setSimError("");
    if (catalog) runEvaluation(payload);
    else void fetchCatalog();
  };

  if (!catalog && !error) {
    return (
      <div className="space-y-3">
        <p className="text-xs text-text-muted">{statusNotice || "Connecting to Sentinel Axon backend…"}</p>
        <Skeleton rows={8} />
      </div>
    );
  }
  if (!catalog) return <ErrorState title="Detection Lab failed to load" message={error} onRetry={retry} />;

  const closeTour = () => {
    markLabTourCompleted();
    setTourOpen(false);
  };

  const restartTour = () => {
    setTourKey((k) => k + 1);
    setTourOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* 1. Header & Application Scope */}
      <header className="pane p-4 space-y-3" data-tour="lab-header">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FlaskConical className="h-4 w-4 text-accent" />
              <h1 className="text-lg font-semibold">Detection Lab</h1>
              <span className="inline-flex items-center gap-1 rounded-sm border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                <ShieldCheck className="h-3 w-3" />
                Read-only sandbox
              </span>
              {changeCount > 0 ? (
                <span className="rounded-sm border border-severity-medium/50 bg-severity-medium/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-severity-medium">
                  {changeCount} experimental {changeCount === 1 ? "edit" : "edits"}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-text-muted">
              Test detection rules against controlled scenarios without changing production behavior.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={restartTour}
              className="inline-flex h-8 items-center gap-1.5 border border-border bg-background px-2.5 text-xs font-medium text-text-muted hover:border-accent hover:text-foreground"
            >
              <HelpCircle className="h-3.5 w-3.5 text-accent" />
              Take a tour
            </button>
            <button
              type="button"
              onClick={() => setEdits(emptyEdits)}
              disabled={changeCount === 0}
              className="inline-flex h-8 items-center gap-1.5 border border-border bg-surface-raised px-3 text-xs font-medium text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5 text-text-muted" />
              Reset defaults
            </button>
            <button
              type="button"
              data-tour="lab-run"
              onClick={() => runEvaluation(payload)}
              disabled={running}
              className="inline-flex h-8 items-center gap-1.5 bg-accent px-3.5 text-xs font-semibold text-[#14171a] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              {running ? "Evaluating…" : "Run evaluation"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs" data-tour="lab-scope">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="lab-application" className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
              Application scope
            </label>
            <select
              id="lab-application"
              value={effectiveAppId}
              onChange={(event) => setSelectedAppId(event.target.value)}
              className="h-8 w-full border border-border bg-background px-2.5 text-xs text-foreground focus:border-accent focus:outline-none sm:w-auto sm:min-w-52"
            >
              <option value="">All applications (global rule library)</option>
              {applications.map((app) => (
                <option key={app.id} value={app.id}>
                  {app.name} ({app.environment})
                </option>
              ))}
            </select>
            {appsLoading ? <span className="text-text-muted">Loading…</span> : null}
            {appsError ? <span className="text-severity-high">Applications unavailable</span> : null}
          </div>

          <span className="text-[11px] text-text-muted">
            {selectedApp ? (
              <>
                Replay scoped to <strong className="text-foreground">{selectedApp.name}</strong> ({selectedApp.environment}) · Scenario evaluation is global (no per-app rule overrides in backend).
              </>
            ) : (
              "Scenario evaluation runs against the global shipped rule library. Changes stay local to this session."
            )}
          </span>
        </div>
      </header>

      {/* 2. Primary Workflow: Configure Rules -> Review Results */}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <RulePanel
          catalog={catalog}
          edits={edits}
          changes={changeCount}
          onChange={setEdits}
          onReset={() => setEdits(emptyEdits)}
        />

        <div className="min-w-0 space-y-4">
          {simError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border border-severity-high/50 bg-surface px-3 py-2 text-xs text-severity-high">
              <span>Evaluation failed: {simError}</span>
              <button type="button" onClick={retry} className="font-semibold underline">
                Retry
              </button>
            </div>
          ) : null}

          {data ? (
            <ResultsPanel data={data} running={running} />
          ) : !simError ? (
            <Skeleton rows={6} />
          ) : null}

          {data && data.baseline.scenarios.length === 0 ? (
            <EmptyState title="No scenarios" description="The scenario library is empty." />
          ) : null}

          {/* 3. Secondary / Advanced Tools (Progressive Disclosure) */}
          <div className="space-y-2" data-tour="lab-advanced">
            <details className="pane group">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-foreground hover:bg-surface-raised">
                <span>
                  Stored incident replay
                  <span className="ml-2 text-xs font-normal text-text-muted">
                    {selectedApp ? `Scoped to ${selectedApp.name}` : "Re-score a real incident read-only"}
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 text-text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-border">
                <ReplayPanel
                  key={effectiveAppId || "all"}
                  overrides={payload}
                  applicationId={effectiveAppId || undefined}
                  applicationName={selectedApp?.name}
                />
              </div>
            </details>

            <details className="pane group">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-foreground hover:bg-surface-raised">
                <span>
                  Rule ablation
                  <span className="ml-2 text-xs font-normal text-text-muted">
                    See which rules uniquely catch each attack scenario
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 text-text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-border">
                <AblationPanel />
              </div>
            </details>
          </div>
        </div>
      </div>

      <LabTour key={tourKey} open={tourOpen} onFinish={closeTour} onSkip={closeTour} />
    </div>
  );
}
