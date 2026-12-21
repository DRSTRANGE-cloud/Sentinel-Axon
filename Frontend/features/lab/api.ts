import { apiJson } from "@/lib/api-client";
import type { AblationRow, Catalog, OverridesPayload, ReplayResponse, SimulateResponse } from "./types";

const json = { "Content-Type": "application/json" };

export const getCatalog = () => apiJson<Catalog>("/v1/lab/catalog");

export const simulate = (overrides: OverridesPayload | null, signal?: AbortSignal) =>
  apiJson<SimulateResponse>("/v1/lab/simulate", {
    method: "POST",
    headers: json,
    body: JSON.stringify(overrides ? { overrides } : {}),
    signal,
  });

export const getAblation = () => apiJson<{ rows: AblationRow[] }>("/v1/lab/ablation");

export const replayIncident = (incidentId: string, overrides: OverridesPayload | null) =>
  apiJson<ReplayResponse>(`/v1/lab/incidents/${incidentId}/replay`, {
    method: "POST",
    headers: json,
    body: JSON.stringify(overrides ? { overrides } : {}),
  });

export interface IncidentOption {
  id: string;
  title: string;
  severity: string;
  risk_score: number;
}

export const listIncidents = () => apiJson<{ incidents: IncidentOption[] }>("/v1/incidents?limit=25");
