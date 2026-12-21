export type LogLevel = "UNKNOWN" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL";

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
  level: "ALL" | LogLevel;
  application: "ALL" | string;
  event: "ALL" | string;
  user: "ALL" | string;
}
