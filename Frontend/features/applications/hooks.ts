"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api-client";

export interface ApplicationInfo {
  id: string;
  workspace_id: string;
  name: string;
  environment: string;
  api_key_prefix?: string | null;
  revoked_at?: string | null;
  events_24h: number;
  last_event_at?: string | null;
  status: string;
}

let cachedApps: ApplicationInfo[] | null = null;
let inflightApps: Promise<ApplicationInfo[]> | null = null;

export function fetchApplicationsOnce(force = false): Promise<ApplicationInfo[]> {
  if (!force && cachedApps) return Promise.resolve(cachedApps);
  if (!force && inflightApps) return inflightApps;
  inflightApps = apiJson<ApplicationInfo[]>("/v1/applications")
    .then((rows) => {
      cachedApps = rows;
      return rows;
    })
    .finally(() => {
      inflightApps = null;
    });
  return inflightApps;
}

export function resolveAppName(appId: string | null | undefined, map: Map<string, string>): string {
  if (!appId) return "Unknown";
  return map.get(appId) ?? appId.slice(0, 8);
}

export function useApplications() {
  const [applications, setApplications] = useState<ApplicationInfo[]>(cachedApps ?? []);
  const [isLoading, setIsLoading] = useState(cachedApps === null);
  const [error, setError] = useState("");

  const reload = useCallback((force = true) => {
    setIsLoading(true);
    return fetchApplicationsOnce(force)
      .then((rows) => {
        setApplications(rows);
        setError("");
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Unable to load applications.");
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    let active = true;
    fetchApplicationsOnce(false)
      .then((rows) => {
        if (active) {
          setApplications(rows);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load applications.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const appNames = useMemo(
    () => new Map(applications.map((app) => [app.id, app.name])),
    [applications]
  );

  return { applications, appNames, isLoading, error, reload };
}
