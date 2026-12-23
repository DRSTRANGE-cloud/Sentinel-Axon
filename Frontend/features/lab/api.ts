import { apiJson, type ApiRequestInit } from "@/lib/api-client";
import type { Catalog, ImpactRow, OverridesPayload, ReplayResponse, SimulateResponse } from "./types";

const json = { "Content-Type": "application/json" };

export const getCatalog = (init?: ApiRequestInit) => apiJson<Catalog>("/v1/lab/catalog", init);

export const simulate = (overrides: OverridesPayload | null, signal?: AbortSignal) =>
  apiJson<SimulateResponse>("/v1/lab/simulate", {
    method: "POST",
    headers: json,
    body: JSON.stringify(overrides ? { overrides } : {}),
    signal,
  });

export const getImpact = (overrides: OverridesPayload | null, signal?: AbortSignal) =>
  apiJson<{ rows: ImpactRow[] }>("/v1/lab/impact", {
    method: "POST",
    headers: json,
    body: JSON.stringify(overrides ? { overrides } : {}),
    signal,
  });

export const replayIncident = (incidentId: string, overrides: OverridesPayload | null) =>
  apiJson<ReplayResponse>(`/v1/lab/incidents/${encodeURIComponent(incidentId)}/replay`, {
    method: "POST",
    headers: json,
    body: JSON.stringify(overrides ? { overrides } : {}),
  });

export interface IncidentOption {
  id: string;
  application_id?: string;
  title: string;
  severity: string;
  risk_score: number;
}

export const listIncidents = (applicationId?: string, init?: ApiRequestInit) => {
  const query = new URLSearchParams({ limit: "25" });
  if (applicationId) query.set("application_id", applicationId);
  return apiJson<{ incidents: IncidentOption[] }>(`/v1/incidents?${query.toString()}`, init);
};
