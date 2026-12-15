import { apiBlob, apiJson } from "@/lib/api-client";

interface IncidentListResponse {
  incidents: IncidentSummary[];
  total: number;
}

export interface IncidentSummary {
  id: string;
  application_id: string;
  title: string;
  description?: string | null;
  attack_type?: string | null;
  severity: string;
  risk_score: number;
  status?: string | null;
  recommendation?: string | null;
  incident_metadata?: Record<string, unknown> | null;
  attack_chain?: unknown[] | Record<string, unknown> | null;
  evidence?: Record<string, unknown> | unknown[] | null;
  ai_summary?: string | null;
  risk_breakdown?: { rule_id: string; points: number; event_ids: string[] }[];
  subject?: string | null;
  last_event_at?: string | null;
  resolution_reason?: "analyst" | "auto_quiet_period" | null;
  linked_events?: IncidentEvent[];
}

export interface IncidentEvent { id: string; event_type: string; created_at: string; user_identifier?: string | null; ip_address?: string | null; user_agent?: string | null; device_name?: string | null; location?: string | null; event_metadata: Record<string, unknown>; risk_points: number; }

export async function fetchIncidents(filters: { severity?: string; status?: string; application_id?: string } = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return apiJson<IncidentListResponse>(`/v1/incidents${query.size ? `?${query}` : ""}`);
}

export async function fetchIncident(id: string) { return apiJson<IncidentSummary>(`/v1/incidents/${encodeURIComponent(id)}`); }
export async function updateIncidentStatus(id: string, status: string) { return apiJson<IncidentSummary>(`/v1/incidents/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }); }
export async function startInvestigation(id: string, force = false) { return apiJson<{ run_id: string; status: string }>(`/v1/incidents/${encodeURIComponent(id)}/investigate${force ? "?force=true" : ""}`, { method: "POST" }); }
export interface Investigation { run_id: string | null; stages: Record<string, { status: string; output?: Record<string, unknown>; error?: string | null; latency_ms?: number | null; usage?: Record<string, number> | null }>; recommendations: { action: string; priority: string; rationale: string; related_rule_ids: string[]; executed: false }[]; mitre: { id: string; name: string }[]; }
export async function fetchInvestigation(id: string) { return apiJson<Investigation>(`/v1/incidents/${encodeURIComponent(id)}/investigation`); }

export async function fetchLatestIncident(): Promise<IncidentSummary | null> {
  const data = await apiJson<IncidentListResponse>("/v1/incidents", {
    headers: {
      Accept: "application/json",
    },
  });

  if (!data || !Array.isArray(data.incidents)) {
    throw new Error("GET /v1/incidents returned an unexpected response shape.");
  }

  const incident = data.incidents[0];
  if (incident === undefined) return null;
  if (
    !incident ||
    typeof incident.id !== "string" ||
    typeof incident.application_id !== "string" ||
    typeof incident.title !== "string" ||
    typeof incident.severity !== "string" ||
    typeof incident.risk_score !== "number"
  ) {
    throw new Error("GET /v1/incidents returned an invalid incident record.");
  }

  return incident;
}

export async function generateIncidentReport(incidentId: string): Promise<Blob> {
  return apiBlob(`/v1/incidents/${encodeURIComponent(incidentId)}/report`, {
    method: "POST",
    headers: {
      Accept: "application/pdf",
    },
  });
}
