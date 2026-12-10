"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchEventLogs } from "./api";
import type { LogRecord } from "./types";

export function useEventLogs(refreshIntervalMs = 4000) {
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const records = await fetchEventLogs();
      setLogs(records);
      setError(null);
      setLastUpdated(new Date().toISOString().substring(11, 19) + " UTC");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load event logs");
    } finally { setIsLoading(false); }
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetchEventLogs().then((records) => {
      if (cancelled) return;
      setLogs(records);
      setError(null);
      setLastUpdated(new Date().toISOString().substring(11, 19) + " UTC");
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to load event logs");
    }).finally(() => { if (!cancelled) setIsLoading(false); });
    const timer = window.setInterval(() => { void refresh(); }, refreshIntervalMs);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [refresh, refreshIntervalMs]);
  return { logs, isLoading, error, lastUpdated, refresh, setError };
}
