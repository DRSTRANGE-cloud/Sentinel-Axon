export type LogLevel = "UNKNOWN" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL";
export type TimeRangePreset = "1h" | "24h" | "7d" | "all";

export interface LogRecord {
  id: string;
  timestamp: string;
  createdAtRaw: string | null;
  level: LogLevel;
  riskPoints: number;
  userId: string | null;
  userLabel: string;
  source: string;
  applicationId: string;
  applicationName: string;
  application: string;
  ip: string | null;
  event: string;
  eventType: string;
  sentence: string;
  details: Array<[string, string]>;
  raw: Record<string, unknown>;
}

export interface LogFilters {
  search: string;
  level: "ALL" | "INFO" | "WARN" | "ERROR" | "CRITICAL";
  application: "ALL" | string;
  event: "ALL" | string;
  user: "ALL" | string;
  ip: "ALL" | string;
  timeRange: TimeRangePreset;
}

export interface UserFacet {
  user_identifier: string;
  label: string | null;
  count: number;
  last_seen: string;
}

export interface EventTypeFacet {
  event_type: string;
  count: number;
}

export interface IpFacet {
  ip_address: string;
  count: number;
}

export interface EventFacets {
  users: UserFacet[];
  event_types: EventTypeFacet[];
  ips: IpFacet[];
}
