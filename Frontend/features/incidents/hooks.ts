"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchIncidents, type IncidentSummary } from "./api";

const CACHE_TTL_MS = 60_000;

let cachedIncidents: IncidentSummary[] | null = null;
let cachedAt = 0;
let inflightIncidents: Promise<IncidentSummary[]> | null = null;

export function fetchIncidentsCached(force = false): Promise<IncidentSummary[]> {
  const fresh = cachedIncidents !== null && Date.now() - cachedAt < CACHE_TTL_MS;
  if (!force && fresh) return Promise.resolve(cachedIncidents!);
  if (!force && inflightIncidents) return inflightIncidents;
  inflightIncidents = fetchIncidents()
    .then((data) => {
      cachedIncidents = data.incidents;
      cachedAt = Date.now();
      return data.incidents;
    })
    .finally(() => {
      inflightIncidents = null;
    });
  return inflightIncidents;
}

export function useIncidentsCache() {
  const [incidents, setIncidents] = useState<IncidentSummary[]>(() => cachedIncidents ?? []);
  const [isLoading, setIsLoading] = useState(
    () => !(cachedIncidents !== null && Date.now() - cachedAt < CACHE_TTL_MS)
  );

  useEffect(() => {
    let active = true;
    fetchIncidentsCached(false)
      .then((rows) => {
        if (active) setIncidents(rows);
      })
      .catch(() => {
        if (active && cachedIncidents === null) setIncidents([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openBySubject = useMemo(() => {
    const map = new Map<string, IncidentSummary>();
    for (const incident of incidents) {
      if (incident.status !== "open" || !incident.subject) continue;
      if (!map.has(incident.subject)) map.set(incident.subject, incident);
    }
    return map;
  }, [incidents]);

  return { incidents, openBySubject, isLoading };
}
