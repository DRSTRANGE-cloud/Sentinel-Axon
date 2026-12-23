import { LEVEL_RISK_RANGES } from "./format";
import type { LogFilters, TimeRangePreset } from "./types";

export const defaultLogFilters: LogFilters = {
  search: "",
  level: "ALL",
  application: "ALL",
  event: "ALL",
  user: "ALL",
  ip: "ALL",
  timeRange: "all",
};

export function timeRangeToSince(preset: TimeRangePreset, nowMs = Date.now()): string | undefined {
  if (preset === "1h") return new Date(nowMs - 60 * 60 * 1000).toISOString();
  if (preset === "24h") return new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  if (preset === "7d") return new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  return undefined;
}

export function filtersToServerParams(filters: LogFilters, debouncedQuery?: string) {
  const levelRange = filters.level === "ALL" ? undefined : LEVEL_RISK_RANGES[filters.level];
  const rawQuery = (debouncedQuery ?? filters.search).trim();
  return {
    eventType: filters.event === "ALL" ? undefined : filters.event,
    applicationId: filters.application === "ALL" ? undefined : filters.application,
    userIdentifier: filters.user === "ALL" ? undefined : filters.user,
    ipAddress: filters.ip === "ALL" ? undefined : filters.ip,
    since: timeRangeToSince(filters.timeRange),
    minRisk: levelRange?.min,
    maxRisk: levelRange?.max,
    q: rawQuery.length >= 2 ? rawQuery : undefined,
  };
}
