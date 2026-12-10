export type Severity = "UNKNOWN" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface ForensicEvent {
  id: string;
  timestamp: string;
  severity: Severity;
  application: string;
  eventType: string;
  userIdentifier: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  deviceName: string | null;
  location: string | null;
  riskPoints: number;
  metadata: Record<string, unknown>;
}
