"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchEventLogs } from "./api";
import type { LogRecord } from "./types";

export function useEventLogs(page: number, pageSize: number, eventType?: string, applicationId?: string, refreshIntervalMs = 4000) {
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const refresh = useCallback(async () => {
    try {
      const response = await fetchEventLogs(pageSize, (page - 1) * pageSize, eventType, applicationId);
      setLogs(response.logs); setTotal(response.total);
      setError(null);
      setLastUpdated(new Date().toISOString().substring(11, 19) + " UTC");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load event logs");
    } finally { setIsLoading(false); }
  }, [page, pageSize, eventType, applicationId]);
  useEffect(() => {
    let cancelled = false;
    fetchEventLogs(pageSize, (page - 1) * pageSize, eventType, applicationId).then((response) => {
      if (cancelled) return;
      setLogs(response.logs); setTotal(response.total);
      setError(null);
      setLastUpdated(new Date().toISOString().substring(11, 19) + " UTC");
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to load event logs");
    }).finally(() => { if (!cancelled) setIsLoading(false); });
    const timer = window.setInterval(() => { void refresh(); }, refreshIntervalMs);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [refresh, refreshIntervalMs, page, pageSize, eventType, applicationId]);
  return { logs, total, isLoading, error, lastUpdated, refresh, setError };
}
