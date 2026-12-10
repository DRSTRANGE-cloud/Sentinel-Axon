"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchLatestIncident } from "./api";
import type { IncidentSummary } from "./api";

export function useLatestIncident() {
  const [incident, setIncident] = useState<IncidentSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    setIsLoading(true);
    try { setIncident(await fetchLatestIncident()); setError(null); }
    catch (reason) { setIncident(null); setError(reason instanceof Error ? reason.message : "Unable to load incident response."); }
    finally { setIsLoading(false); }
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetchLatestIncident().then((record) => { if (!cancelled) { setIncident(record); setError(null); } })
      .catch((reason: unknown) => { if (!cancelled) { setIncident(null); setError(reason instanceof Error ? reason.message : "Unable to load incident response."); } })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, []);
  return { incident, isLoading, error, refresh };
}
