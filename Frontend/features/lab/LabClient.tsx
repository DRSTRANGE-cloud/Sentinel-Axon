"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { getCatalog, simulate } from "./api";
import { AblationPanel } from "./components/AblationPanel";
import { ReplayPanel } from "./components/ReplayPanel";
import { ResultsPanel } from "./components/ResultsPanel";
import { RulePanel } from "./components/RulePanel";
import { countChanges, emptyEdits, toPayload } from "./overrides";
import type { Catalog, Edits, SimulateResponse } from "./types";

export default function LabClient() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [edits, setEdits] = useState<Edits>(emptyEdits);
  const [data, setData] = useState<SimulateResponse | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const latest = useRef(0);

  const payload = useMemo(() => toPayload(edits), [edits]);
  const payloadKey = JSON.stringify(payload);

  const loadCatalog = useCallback(() => {
    getCatalog()
      .then((response) => {
        setCatalog(response);
        setError("");
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Re-run the scenarios shortly after the last edit. Older responses are ignored.
  useEffect(() => {
    if (!catalog) return;
    const ticket = ++latest.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setRunning(true);
      simulate(payload, controller.signal)
        .then((response) => {
          if (ticket !== latest.current) return;
          setData(response);
          setError("");
        })
        .catch((reason: Error) => {
          if (ticket === latest.current && reason.name !== "AbortError") setError(reason.message);
        })
        .finally(() => {
          if (ticket === latest.current) setRunning(false);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // payloadKey captures payload by value so the effect runs only when the edits really change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, payloadKey]);

  const retry = () => {
    setError("");
    if (catalog) setEdits((current) => ({ ...current }));
    else loadCatalog();
  };

  if (!catalog && !error) return <Skeleton rows={8} />;
  if (!catalog) return <ErrorState title="Detection Lab failed to load" message={error} onRetry={retry} />;

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-lg font-semibold">Detection Lab</h1>
        <p className="mt-1 max-w-3xl text-sm text-text-muted">
          A read-only sandbox. Attack and normal-traffic scenarios run through the same rules engine that scores real events, so you can see what a change would catch or break before changing anything. Nothing here reads from or writes to your real events, incidents or applications, except the optional replay, which only reads one incident.
        </p>
      </header>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <RulePanel catalog={catalog} edits={edits} changes={countChanges(edits)} onChange={setEdits} onReset={() => setEdits(emptyEdits)} />
        <div className="space-y-4">
          {error ? <ErrorState title="Simulation failed" message={error} onRetry={retry} /> : null}
          {data ? <ResultsPanel data={data} running={running} /> : !error ? <Skeleton rows={6} /> : null}
          {data && data.baseline.scenarios.length === 0 ? <EmptyState title="No scenarios" description="The scenario library is empty." /> : null}
          <AblationPanel />
          <ReplayPanel overrides={payload} />
        </div>
      </div>
    </div>
  );
}
