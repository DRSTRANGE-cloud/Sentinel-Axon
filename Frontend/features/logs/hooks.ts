"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchEventLogs } from "./api";
import type { LogRecord } from "./types";

export function useEventLogs(
  page: number,
  pageSize: number,
  eventType?: string,
  applicationId?: string,
  userIdentifier?: string,
  appNames: Map<string, string> = new Map(),
  refreshIntervalMs = 4000
) {
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [total, setTotal] = useState(0);

  const requestIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const appNamesRef = useRef(appNames);
  useEffect(() => {
    appNamesRef.current = appNames;
  }, [appNames]);

  const load = useCallback(
    async (options: { initial?: boolean } = {}) => {
      if (!options.initial && inFlightRef.current) return;
      const ticket = ++requestIdRef.current;
      inFlightRef.current = true;
      if (options.initial || !hasLoadedRef.current) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      try {
        const response = await fetchEventLogs(
          pageSize,
          (page - 1) * pageSize,
          eventType,
          applicationId,
          userIdentifier,
          appNamesRef.current
        );
        if (ticket !== requestIdRef.current) return;
        setLogs(response.logs);
        setTotal(response.total);
        hasLoadedRef.current = true;
        setError(null);
        setLastUpdated(new Date().toISOString());
      } catch (reason) {
        if (ticket !== requestIdRef.current) return;
        setError(reason instanceof Error ? reason.message : "Unable to load event logs");
      } finally {
        if (ticket === requestIdRef.current) {
          inFlightRef.current = false;
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [page, pageSize, eventType, applicationId, userIdentifier]
  );

  useEffect(() => {
    void load({ initial: true });
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, refreshIntervalMs);
    const onVisibility = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load, refreshIntervalMs]);

  const refresh = useCallback(() => load(), [load]);

  return { logs, total, isLoading, isRefreshing, error, lastUpdated, refresh, setError };
}
