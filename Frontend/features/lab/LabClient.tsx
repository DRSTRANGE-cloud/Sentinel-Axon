"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FlaskConical, Loader2, Play, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import { useApplications } from "@/features/applications/hooks";
import { formatIstTime } from "@/lib/time";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { getCatalog, getImpact, simulate } from "./api";
import { CoverageInsights } from "./components/CoverageInsights";
import { CoverageMatrix } from "./components/CoverageMatrix";
import { buildCoverageModel, type CoverageFocus } from "./coverage";
import { ImpactPanel } from "./components/ImpactPanel";
import { LabTour } from "./components/LabTour";
import { ReplayPanel } from "./components/ReplayPanel";
import { MetricsBar, ResultsPanel } from "./components/ResultsPanel";
import { RulePanel } from "./components/RulePanel";
import { SandboxChangesCard } from "./components/SandboxChangesCard";
import { countChanges, emptyEdits, toPayload } from "./overrides";
import { hasCompletedLabTour, markLabTourCompleted } from "./tutorial";
import type { Catalog, Edits, ImpactRow, SimulateResponse } from "./types";

type LabTab = "scenarios" | "impact" | "coverage" | "replay";
const TAB_ORDER: LabTab[] = ["scenarios", "impact", "coverage", "replay"];

function readHashTab(): LabTab {
  if (typeof window === "undefined") return "scenarios";
  const hash = window.location.hash.replace("#", "");
  return TAB_ORDER.includes(hash as LabTab) ? (hash as LabTab) : "scenarios";
}

export default function LabClient() {
  const { applications, isLoading: appsLoading, error: appsError } = useApplications();
  const [selectedAppId, setSelectedAppId] = useState("");
  const [activeTab, setActiveTab] = useState<LabTab>("scenarios");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [edits, setEdits] = useState<Edits>(emptyEdits);
  const [data, setData] = useState<SimulateResponse | null>(null);
  const [impactRows, setImpactRows] = useState<ImpactRow[] | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState("");
  const [error, setError] = useState("");
  const [simError, setSimError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [impactRetryNonce, setImpactRetryNonce] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourBannerDismissed, setTourBannerDismissed] = useState(true);
  const [tourKey, setTourKey] = useState(0);
  const [coverageFocus, setCoverageFocus] = useState<CoverageFocus>(null);
  const tourButtonRef = useRef<HTMLButtonElement>(null);
  const latest = useRef(0);
  const impactTicket = useRef(0);

  const payload = useMemo(() => toPayload(edits), [edits]);
  const payloadKey = JSON.stringify(payload);
  const changeCount = countChanges(edits);

  const selectedApp = useMemo(
    () => applications.find((app) => app.id === selectedAppId) ?? null,
    [applications, selectedAppId]
  );
  const effectiveAppId = selectedApp?.id ?? "";

  // Sync initial & external hash changes to active tab without hydration mismatch.
  useEffect(() => {
    const sync = () => setActiveTab(readHashTab());
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("hashchange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  const selectTab = useCallback((tab: LabTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${tab}`);
    }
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

  // Single reactive evaluation path: debounced after edits settle or retryNonce bumps.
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
          setLastUpdated(formatIstTime(new Date()));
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
    // payloadKey captures payload by value so the effect runs only when edits or retryNonce change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, payloadKey, retryNonce]);

  // Run rule impact analysis after each successful evaluation; kept mounted across tabs.
  useEffect(() => {
    if (!catalog || !data) return;
    const ticket = ++impactTicket.current;
    const controller = new AbortController();
    const startTimer = window.setTimeout(() => {
      setImpactLoading(true);
      setImpactError("");
      getImpact(payload, controller.signal)
        .then((response) => {
          if (ticket !== impactTicket.current) return;
          setImpactRows(response.rows);
          setImpactError("");
        })
        .catch((reason: unknown) => {
          if (ticket === impactTicket.current && !(reason instanceof Error && reason.name === "AbortError")) {
            setImpactError(reason instanceof Error ? reason.message : "Unable to analyze rule impact.");
          }
        })
        .finally(() => {
          if (ticket === impactTicket.current) setImpactLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(startTimer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, data, payloadKey, impactRetryNonce]);

  // Open the guided tour softly on first visit only; keep banner visible until completed/dismissed.
  useEffect(() => {
    if (!catalog) return;
    if (hasCompletedLabTour()) return;
    const timer = window.setTimeout(() => {
      setTourBannerDismissed(false);
      setTourOpen(true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [catalog]);

  const activeRunSet = data ? (data.modified ?? data.baseline) : null;

  const coverageModel = useMemo(
    () => (catalog && activeRunSet ? buildCoverageModel(catalog.rules, activeRunSet) : null),
    [catalog, activeRunSet]
  );

  const coverageGapCount = coverageModel?.gapCount ?? 0;

  const retry = () => {
    setError("");
    setSimError("");
    if (catalog) setRetryNonce((n) => n + 1);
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
    setTourBannerDismissed(true);
    setTourOpen(false);
  };

  const dismissTourBanner = () => {
    markLabTourCompleted();
    setTourBannerDismissed(true);
  };

  const restartTour = () => {
    setTourKey((k) => k + 1);
    setTourOpen(true);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectTab(TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length]);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectTab(TAB_ORDER[0]);
    } else if (event.key === "End") {
      event.preventDefault();
      selectTab(TAB_ORDER[TAB_ORDER.length - 1]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Dismissible invite banner shown until the v2 tour is finished or dismissed */}
      {!tourBannerDismissed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-foreground">
            <Sparkles className="h-4 w-4 shrink-0 text-accent" />
            <span className="font-medium">New here? Take the 1-minute tour</span>
            <span className="hidden text-text-muted sm:inline">
              Walk through rules, metrics, rule impact, coverage heatmap, and incident replay.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={restartTour}
              className="inline-flex min-h-[40px] items-center gap-1.5 bg-accent px-3 text-xs font-semibold text-[#14171a] hover:opacity-90 sm:min-h-0 sm:h-7"
            >
              <Play className="h-3 w-3 fill-current" />
              Start tour
            </button>
            <button
              type="button"
              onClick={dismissTourBanner}
              className="min-h-[40px] px-2 text-xs text-text-muted hover:text-foreground sm:min-h-0 sm:h-7"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {/* 1. Header & Application Scope */}
      <header className="pane space-y-3 p-4" data-tour="lab-header">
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
              ref={tourButtonRef}
              type="button"
              onClick={restartTour}
              className="inline-flex min-h-[40px] items-center gap-1.5 border border-accent/60 bg-accent/10 px-3 text-xs font-semibold text-accent transition-colors hover:border-accent hover:bg-accent/20 sm:min-h-0 sm:h-8"
            >
              <Play className="h-3 w-3 fill-current" />
              Take a tour
            </button>
            <button
              type="button"
              onClick={() => setEdits(emptyEdits)}
              disabled={changeCount === 0}
              className="inline-flex min-h-[40px] items-center gap-1.5 border border-border bg-surface-raised px-3 text-xs font-medium text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-0 sm:h-8"
            >
              <RotateCcw className="h-3.5 w-3.5 text-text-muted" />
              Reset defaults
            </button>

            <div
              data-tour="lab-run"
              role="status"
              className={`inline-flex min-h-[40px] items-center gap-1.5 border px-3 text-xs font-medium whitespace-nowrap sm:min-h-0 sm:h-8 ${
                simError
                  ? "border-severity-high/50 bg-severity-high/10 text-severity-high"
                  : running
                    ? "border-accent/40 bg-accent/10 text-accent"
                    : "border-border bg-background text-text-muted"
              }`}
            >
              {running ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                  Evaluating…
                </>
              ) : simError ? (
                <>
                  <AlertCircle className="h-3.5 w-3.5" />
                  Evaluation failed
                  <button type="button" onClick={retry} className="ml-1 font-semibold underline">
                    Retry
                  </button>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-severity-low" />
                  {lastUpdated ? `Updated ${lastUpdated}` : "Ready"}
                </>
              )}
            </div>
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
              className="min-h-[40px] w-full border border-border bg-background px-2.5 text-xs text-foreground focus:border-accent focus:outline-none sm:min-h-0 sm:h-8 sm:w-auto sm:min-w-52"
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
                Replay scoped to <strong className="text-foreground">{selectedApp.name}</strong> ({selectedApp.environment}) · Scenario evaluation is global.
              </>
            ) : (
              "Scenario evaluation runs against the global shipped rule library. Changes stay local to this session."
            )}
          </span>
        </div>
      </header>

      {/* 2. Two-column Workspace: Single-scroll Left Rail + Tabbed Right Workspace */}
      <div
        data-tour="lab-coverage-workspace"
        className={`grid items-start gap-4 ${
          activeTab === "coverage"
            ? "xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]"
            : "xl:grid-cols-[minmax(0,31rem)_minmax(0,1fr)]"
        }`}
      >
        <div className="space-y-3">
          {/* Keep RulePanel and SandboxChangesCard mounted so edits and local state survive tab switches */}
          <div hidden={activeTab === "coverage"} className="space-y-3">
            <RulePanel
              catalog={catalog}
              edits={edits}
              changes={changeCount}
              onChange={setEdits}
              onReset={() => setEdits(emptyEdits)}
            />
            <SandboxChangesCard
              catalog={catalog}
              edits={edits}
              onChange={setEdits}
              onResetAll={() => setEdits(emptyEdits)}
            />
          </div>

          {activeTab === "coverage" && coverageModel ? (
            <CoverageInsights
              model={coverageModel}
              focus={coverageFocus}
              setFocus={setCoverageFocus}
              changeCount={changeCount}
              onEditRules={() => selectTab("scenarios")}
            />
          ) : null}
        </div>

        <div className="min-w-0 space-y-3">
          {simError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border border-severity-high/50 bg-surface px-3 py-2 text-xs text-severity-high">
              <span>Evaluation failed: {simError}</span>
              <button type="button" onClick={retry} className="font-semibold underline">
                Retry
              </button>
            </div>
          ) : null}

          {/* Metrics stay visible above tabs */}
          {data ? (
            <MetricsBar baseline={data.baseline.metrics} modified={data.modified?.metrics ?? null} />
          ) : !simError ? (
            <Skeleton rows={2} />
          ) : null}

          {/* Tab bar */}
          <div
            role="tablist"
            aria-label="Detection Lab views"
            data-tour="lab-tabs"
            onKeyDown={handleTabKeyDown}
            className="scroll-shadow-x flex flex-nowrap gap-1 overflow-x-auto whitespace-nowrap border-b border-border [--scroll-shadow-bg:var(--color-background)]"
          >
            <TabButton
              id="scenarios"
              active={activeTab === "scenarios"}
              label="Scenarios"
              badge={data ? String(data.baseline.scenarios.length) : undefined}
              onClick={() => selectTab("scenarios")}
            />
            <TabButton
              id="impact"
              active={activeTab === "impact"}
              label="Rule impact"
              badge={
                impactLoading
                  ? "Analyzing…"
                  : impactError
                    ? "Failed"
                    : impactRows
                      ? String(impactRows.length)
                      : undefined
              }
              badgeTone={impactError ? "error" : impactLoading ? "accent" : "neutral"}
              onClick={() => selectTab("impact")}
            />
            <TabButton
              id="coverage"
              active={activeTab === "coverage"}
              label="Coverage"
              badge={
                activeRunSet
                  ? coverageGapCount > 0
                    ? `${coverageGapCount} ${coverageGapCount === 1 ? "gap" : "gaps"}`
                    : "0 gaps"
                  : undefined
              }
              badgeTone={activeRunSet && coverageGapCount > 0 ? "warn" : "ok"}
              onClick={() => selectTab("coverage")}
            />
            <TabButton
              id="replay"
              active={activeTab === "replay"}
              label="Incident replay"
              onClick={() => selectTab("replay")}
            />
          </div>

          {/* All panels stay mounted so requests and state survive tab switches */}
          <div role="tabpanel" id="panel-scenarios" aria-labelledby="tab-scenarios" hidden={activeTab !== "scenarios"}>
            {data ? (
              <ResultsPanel data={data} running={running} />
            ) : !simError ? (
              <Skeleton rows={6} />
            ) : null}
            {data && data.baseline.scenarios.length === 0 ? (
              <EmptyState title="No scenarios" description="The scenario library is empty." />
            ) : null}
          </div>

          <div role="tabpanel" id="panel-impact" aria-labelledby="tab-impact" hidden={activeTab !== "impact"}>
            <ImpactPanel
              rows={impactRows}
              loading={impactLoading}
              error={impactError}
              onRetry={() => setImpactRetryNonce((n) => n + 1)}
            />
          </div>

          <div role="tabpanel" id="panel-coverage" aria-labelledby="tab-coverage" hidden={activeTab !== "coverage"}>
            {coverageModel ? (
              <CoverageMatrix
                model={coverageModel}
                focus={coverageFocus}
                setFocus={setCoverageFocus}
                isModified={data?.modified !== null}
              />
            ) : (
              <Skeleton rows={6} />
            )}
          </div>

          <div role="tabpanel" id="panel-replay" aria-labelledby="tab-replay" hidden={activeTab !== "replay"} className="pane" data-tour="lab-replay">
            <ReplayPanel
              key={effectiveAppId || "all"}
              overrides={payload}
              applicationId={effectiveAppId || undefined}
              applicationName={selectedApp?.name}
            />
          </div>
        </div>
      </div>

      <LabTour
        key={tourKey}
        open={tourOpen}
        onFinish={closeTour}
        onSkip={closeTour}
        onSelectTab={selectTab}
        returnFocusRef={tourButtonRef}
      />
    </div>
  );
}

function TabButton({
  id,
  active,
  label,
  badge,
  badgeTone = "neutral",
  onClick,
}: {
  id: LabTab;
  active: boolean;
  label: string;
  badge?: string;
  badgeTone?: "neutral" | "accent" | "warn" | "error" | "ok";
  onClick: () => void;
}) {
  const toneClass =
    badgeTone === "error"
      ? "border-severity-critical/50 bg-severity-critical/10 text-severity-critical"
      : badgeTone === "warn"
        ? "border-severity-medium/50 bg-severity-medium/10 text-severity-medium"
        : badgeTone === "accent"
          ? "border-accent/50 bg-accent/10 text-accent"
          : badgeTone === "ok"
            ? "border-severity-low/50 bg-severity-low/10 text-severity-low"
            : "border-border bg-background text-text-muted";

  return (
    <button
      id={`tab-${id}`}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={`panel-${id}`}
      tabIndex={active ? 0 : -1}
      onClick={onClick}
      className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold transition-colors sm:min-h-0 ${
        active
          ? "border-accent bg-surface text-accent"
          : "border-transparent text-text-muted hover:bg-surface-raised/60 hover:text-foreground"
      }`}
    >
      <span>{label}</span>
      {badge ? (
        <span className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] leading-none ${toneClass}`}>
          {badgeTone === "ok" ? <CheckCircle2 className="h-2.5 w-2.5" /> : null}
          {badge}
        </span>
      ) : null}
    </button>
  );
}
