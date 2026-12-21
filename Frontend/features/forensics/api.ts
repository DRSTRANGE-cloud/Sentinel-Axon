import { apiJson } from "@/lib/api-client";
import { formatIstTimestamp } from "@/lib/time";
import type { ForensicEvent, Severity } from "./types";

interface BackendEvent {
  id: string;
  application_id: string;
  event_type: string;
  created_at: string;
  user_identifier: string | null;
  ip_address: string | null;
  user_agent: string | null;
  device_name: string | null;
  location: string | null;
  event_metadata: Record<string, unknown>;
  risk_points: number;
}

interface EventsApiResponse {
  events: BackendEvent[];
  total: number;
}

export async function fetchForensicEvent(eventId?: string): Promise<ForensicEvent | null> {
  if (eventId) {
    const event = await apiJson<BackendEvent>(`/v1/events/${encodeURIComponent(eventId)}`, {
      headers: { Accept: "application/json" },
    });
    if (!event || typeof event.id !== "string") {
      throw new Error(`GET /v1/events/${eventId} returned an unexpected response shape.`);
    }
    return mapEvent(event);
  }
  const data = await apiJson<EventsApiResponse>("/v1/events?limit=1", {
    headers: { Accept: "application/json" },
  });
  if (!data || !Array.isArray(data.events)) {
    throw new Error("GET /v1/events returned an unexpected response shape.");
  }
  const event = data.events[0];
  return event ? mapEvent(event) : null;
}

export async function fetchEntityTimeline(
  entityType: "user_identifier" | "ip_address",
  value: string,
  options: { limit?: number; offset?: number; order?: "asc" | "desc" } = {}
): Promise<{ events: ForensicEvent[]; total: number }> {
  const limit = options.limit ?? 200;
  const offset = options.offset ?? 0;
  const order = options.order ?? "asc";
  const query = new URLSearchParams({ [entityType]: value, limit: String(limit), offset: String(offset) });
  const data = await apiJson<EventsApiResponse>(`/v1/events?${query}`, { headers: { Accept: "application/json" } });
  if (!data || !Array.isArray(data.events)) throw new Error("GET /v1/events returned an unexpected response shape.");
  const mapped = data.events.map(mapEvent);
  return { events: order === "asc" ? mapped.reverse() : mapped, total: data.total };
}

function mapEvent(event: BackendEvent): ForensicEvent {
  const metadata = event.event_metadata ?? {};
  const rawSeverity = metadata.severity ?? metadata.level;
  const severity = typeof rawSeverity === "string" ? rawSeverity.toUpperCase() : "UNKNOWN";
  const levels: Severity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  return {
    id: event.id,
    timestamp: formatIstTimestamp(event.created_at),
    severity: levels.includes(severity as Severity) ? severity as Severity : "UNKNOWN",
    application: event.application_id,
    eventType: event.event_type,
    userIdentifier: event.user_identifier,
    ipAddress: event.ip_address,
    userAgent: event.user_agent,
    deviceName: event.device_name,
    location: event.location,
    riskPoints: event.risk_points,
    metadata,
  };
}
