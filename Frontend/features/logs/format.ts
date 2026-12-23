import type { LogLevel } from "./types";

export interface EventLike {
  event_type?: string | null;
  user_identifier?: string | null;
  ip_address?: string | null;
  device_name?: string | null;
  location?: string | null;
  risk_points?: number | null;
  event_metadata?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export type FilterableLevel = "INFO" | "WARN" | "ERROR" | "CRITICAL";

export const LEVEL_RISK_RANGES: Record<FilterableLevel, { min?: number; max?: number }> = {
  INFO: { max: 0 },
  WARN: { min: 1, max: 14 },
  ERROR: { min: 15, max: 29 },
  CRITICAL: { min: 30 },
};

const VALID_LEVELS = new Set<LogLevel>(["DEBUG", "INFO", "WARN", "ERROR", "CRITICAL"]);
const LOCAL_IP_NOTE = "Local or proxy address: the shop did not pass the visitor's real IP";

function safeMeta(event: EventLike | null | undefined): Record<string, unknown> {
  if (!event || typeof event !== "object") return {};
  const candidate = event.event_metadata ?? event.metadata;
  return candidate && typeof candidate === "object" && !Array.isArray(candidate) ? candidate : {};
}

function asNonEmptyString(value: unknown, maxLen = 60): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function asReadableWords(value: string): string {
  return value.replaceAll("_", " ").trim().toLowerCase();
}

function isLocalOrNonRoutableIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 10) return true; // Private 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // Private 172.16.0.0/12
  if (a === 192 && b === 168) return true; // Private 192.168.0.0/16
  if (a === 169 && b === 254) return true; // Link-local 169.254.0.0/16
  return false;
}

function isLocalOrNonRoutableIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "0:0:0:0:0:0:0:1") return true; // Loopback
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return true; // Link-local fe80::/10
  if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true; // Unique-local fc00::/7
  return false;
}

export function ipDisplay(ip: string | null | undefined): { text: string; note: string | null } {
  if (typeof ip !== "string") return { text: "—", note: null };
  let candidate = ip.trim();
  if (!candidate) return { text: "—", note: null };

  const original = candidate;
  if (candidate.startsWith("[") && candidate.includes("]")) {
    candidate = candidate.slice(1, candidate.indexOf("]"));
  }
  const zoneIndex = candidate.indexOf("%");
  if (zoneIndex !== -1) candidate = candidate.slice(0, zoneIndex);
  if (candidate.includes("/")) {
    candidate = candidate.split("/", 1)[0];
  }
  if (candidate.toLowerCase().startsWith("::ffff:")) {
    const mapped = candidate.slice(7);
    if (mapped.includes(".")) candidate = mapped;
  }

  if (candidate.includes(".") ? isLocalOrNonRoutableIpv4(candidate) : isLocalOrNonRoutableIpv6(candidate)) {
    return { text: "Not forwarded", note: LOCAL_IP_NOTE };
  }
  return { text: original, note: null };
}

export function readableEventType(value: string | null | undefined): string {
  const raw = typeof value === "string" && value.trim() ? value.trim() : "Unknown";
  return raw
    .toLowerCase()
    .split("_")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

export function shortUserId(userId: string | null | undefined): string {
  const raw = asNonEmptyString(userId, 200);
  if (!raw) return "";
  if (raw.length <= 11) return raw;
  return `${raw.slice(0, 6)}…${raw.slice(-4)}`;
}

export function userLabel(event: EventLike | null | undefined): string {
  const meta = safeMeta(event);
  const fromLabel = asNonEmptyString(meta.user_label, 60);
  if (fromLabel) return fromLabel;
  const fromName = asNonEmptyString(meta.user_name, 60);
  if (fromName) return fromName;
  const shortened = shortUserId(event?.user_identifier);
  return shortened || "Unknown";
}

export function deriveLevel(event: EventLike | null | undefined): LogLevel {
  const meta = safeMeta(event);
  const rawLevel = meta.level ?? meta.severity;
  if (typeof rawLevel === "string") {
    const normalized = rawLevel.trim().toUpperCase() as LogLevel;
    if (VALID_LEVELS.has(normalized)) return normalized;
  }
  const points = typeof event?.risk_points === "number" && Number.isFinite(event.risk_points) ? event.risk_points : 0;
  if (LEVEL_RISK_RANGES.CRITICAL.min !== undefined && points >= LEVEL_RISK_RANGES.CRITICAL.min) return "CRITICAL";
  if (LEVEL_RISK_RANGES.ERROR.min !== undefined && points >= LEVEL_RISK_RANGES.ERROR.min) return "ERROR";
  if (LEVEL_RISK_RANGES.WARN.min !== undefined && points >= LEVEL_RISK_RANGES.WARN.min) return "WARN";
  return "INFO";
}

function formatDetailValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    const items = value
      .map((item) => (typeof item === "string" || typeof item === "number" ? String(item) : null))
      .filter((item): item is string => Boolean(item));
    return items.length ? items.join(", ") : null;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

export function describeEvent(event: EventLike | null | undefined): {
  sentence: string;
  details: Array<[string, string]>;
} {
  try {
    const meta = safeMeta(event);
    const kind = typeof event?.event_type === "string" ? event.event_type.trim().toUpperCase() : "UNKNOWN";
    const user = userLabel(event);
    const ip = asNonEmptyString(event?.ip_address, 100);
    const details: Array<[string, string]> = [];

    for (const [key, value] of Object.entries(meta)) {
      if (key === "user_label" || key === "user_name") continue;
      const formatted = formatDetailValue(value);
      if (formatted) details.push([key.replaceAll("_", " "), formatted]);
    }

    switch (kind) {
      case "LOGIN_SUCCESS": {
        const role = asNonEmptyString(meta.role, 40);
        return { sentence: role ? `${user} signed in as ${role}` : `${user} signed in`, details };
      }
      case "LOGIN_FAILED": {
        const rawReason = asNonEmptyString(meta.reason, 80);
        const reason =
          rawReason === "bad_password"
            ? "wrong password"
            : rawReason
              ? asReadableWords(rawReason)
              : "authentication failed";
        return { sentence: `Failed sign-in for ${user}: ${reason}`, details };
      }
      case "LOGOUT":
        return { sentence: `${user} signed out`, details };
      case "DATA_EXPORT": {
        const count =
          typeof meta.record_count === "number" && Number.isFinite(meta.record_count)
            ? meta.record_count
            : null;
        const resource = asNonEmptyString(meta.resource, 60) ?? "data";
        return {
          sentence:
            count !== null
              ? `${user} exported ${count} ${resource} record(s)`
              : `${user} exported ${resource} records`,
          details,
        };
      }
      case "ORDER_PLACED": {
        const total =
          typeof meta.items_total_server === "number" && Number.isFinite(meta.items_total_server)
            ? meta.items_total_server
            : typeof meta.items_total_server === "string" && meta.items_total_server.trim()
              ? meta.items_total_server.trim()
              : null;
        const method = asNonEmptyString(meta.payment_method, 40);
        const parts = [`${user} placed an order`];
        if (total !== null) parts.push(`for ₹${total}`);
        if (method) parts.push(`(${method})`);
        return { sentence: parts.join(" "), details };
      }
      case "ORDER_DELIVERED":
        return { sentence: `Order delivered for ${user}`, details };
      case "ROLE_CHANGE":
        return { sentence: `Role change by ${user}`, details };
      case "PROFILE_UPDATE": {
        const rawFields = Array.isArray(meta.changed_fields)
          ? meta.changed_fields.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          : [];
        return {
          sentence: rawFields.length
            ? `${user} updated profile (${rawFields.join(", ")})`
            : `${user} updated profile`,
          details,
        };
      }
      case "AUTHZ_DENIED": {
        const guard = asNonEmptyString(meta.guard, 60);
        return {
          sentence: guard ? `Access denied for ${user} (${guard})` : `Access denied for ${user}`,
          details,
        };
      }
      case "RATE_LIMITED": {
        const actor = user !== "Unknown" ? user : ip || "Unknown";
        return { sentence: `Rate limit hit by ${actor}`, details };
      }
      default: {
        const readable = readableEventType(event?.event_type);
        return { sentence: user !== "Unknown" ? `${readable} by ${user}` : readable, details };
      }
    }
  } catch {
    return { sentence: readableEventType(event?.event_type), details: [] };
  }
}
