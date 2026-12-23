import type { EventFacets, LogRecord } from "./types";
import { formatIstTimestamp } from "@/lib/time";
import { apiJson } from "@/lib/api-client";
import { resolveAppName } from "@/features/applications/hooks";
import { deriveLevel, describeEvent, readableEventType, userLabel } from "./format";

export interface EventsApiResponse {
  events: BackendEvent[];
  total: number;
}

export interface BackendEvent {
  id: string;
  application_id?: string | null;
  event_type?: string | null;
  created_at?: string | null;
  user_identifier?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  device_name?: string | null;
  location?: string | null;
  event_metadata?: Record<string, unknown> | null;
  risk_points?: number | null;
}

export interface FetchEventLogsPageOptions {
  limit?: number;
  offset?: number;
  eventType?: string;
  applicationId?: string;
  userIdentifier?: string;
  ipAddress?: string;
  since?: string;
  until?: string;
  minRisk?: number;
  maxRisk?: number;
  q?: string;
  appNames?: Map<string, string>;
}

export async function fetchEventLogsPage(
  options: FetchEventLogsPageOptions = {}
): Promise<{ logs: LogRecord[]; total: number }> {
  const {
    limit = 50,
    offset = 0,
    eventType,
    applicationId,
    userIdentifier,
    ipAddress,
    since,
    until,
    minRisk,
    maxRisk,
    q,
    appNames = new Map(),
  } = options;

  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (eventType) query.set("event_type", eventType);
  if (applicationId) query.set("application_id", applicationId);
  if (userIdentifier) query.set("user_identifier", userIdentifier);
  if (ipAddress) query.set("ip_address", ipAddress);
  if (since) query.set("since", since);
  if (until) query.set("until", until);
  if (minRisk !== undefined) query.set("min_risk", String(minRisk));
  if (maxRisk !== undefined) query.set("max_risk", String(maxRisk));
  if (q && q.trim().length >= 2) query.set("q", q.trim());

  const data = await apiJson<EventsApiResponse>(`/v1/events?${query}`, {
    headers: { Accept: "application/json" },
  });

  if (!data || !Array.isArray(data.events)) {
    throw new Error("GET /v1/events returned an unexpected response shape.");
  }
  if (data.events.some((event) => !event || typeof event.id !== "string" || !event.id)) {
    throw new Error("GET /v1/events returned an event without a valid ID.");
  }

  return {
    logs: data.events.map((event) => mapEventToLogRecord(event, appNames)),
    total: data.total,
  };
}

export function fetchEventLogs(
  limit = 50,
  offset = 0,
  eventType?: string,
  applicationId?: string,
  userIdentifier?: string,
  appNames: Map<string, string> = new Map()
): Promise<{ logs: LogRecord[]; total: number }> {
  return fetchEventLogsPage({ limit, offset, eventType, applicationId, userIdentifier, appNames });
}

export async function fetchEventFacets(options: {
  applicationId?: string;
  since?: string;
  until?: string;
} = {}): Promise<EventFacets> {
  const query = new URLSearchParams();
  if (options.applicationId) query.set("application_id", options.applicationId);
  if (options.since) query.set("since", options.since);
  if (options.until) query.set("until", options.until);
  const data = await apiJson<EventFacets>(`/v1/events/facets${query.size ? `?${query}` : ""}`, {
    headers: { Accept: "application/json" },
  });
  return {
    users: Array.isArray(data?.users) ? data.users : [],
    event_types: Array.isArray(data?.event_types) ? data.event_types : [],
    ips: Array.isArray(data?.ips) ? data.ips : [],
  };
}

export async function fetchUserRecentEvents(userIdentifier: string, limit = 8): Promise<BackendEvent[]> {
  const query = new URLSearchParams({ user_identifier: userIdentifier, limit: String(limit), offset: "0" });
  const data = await apiJson<EventsApiResponse>(`/v1/events?${query}`, {
    headers: { Accept: "application/json" },
  });
  return Array.isArray(data?.events) ? data.events : [];
}

export function mapEventToLogRecord(event: BackendEvent, appNames: Map<string, string> = new Map()): LogRecord {
  const metadata = event.event_metadata && typeof event.event_metadata === "object" && !Array.isArray(event.event_metadata)
    ? event.event_metadata
    : {};
  const eventType = event.event_type || "Unknown";
  const applicationId = event.application_id || "";
  const applicationName = resolveAppName(applicationId, appNames);
  const { sentence, details } = describeEvent(event);
  const label = userLabel(event);

  return {
    id: event.id,
    timestamp: event.created_at ? formatIstTimestamp(event.created_at) : "Unknown",
    createdAtRaw: event.created_at ?? null,
    level: deriveLevel(event),
    riskPoints: typeof event.risk_points === "number" ? event.risk_points : 0,
    userId: event.user_identifier ?? null,
    userLabel: label,
    source: event.ip_address ?? event.user_identifier ?? "Unknown",
    applicationId,
    applicationName,
    application: applicationName,
    ip: event.ip_address ?? null,
    event: readableEventType(eventType),
    eventType,
    sentence,
    details,
    raw: {
      ...metadata,
      id: event.id,
      application_id: event.application_id,
      event_type: eventType,
      created_at: event.created_at ? formatIstTimestamp(event.created_at) : null,
      user_identifier: event.user_identifier,
      ip_address: event.ip_address,
      user_agent: event.user_agent,
      device_name: event.device_name,
      location: event.location,
      risk_points: event.risk_points,
    },
  };
}
