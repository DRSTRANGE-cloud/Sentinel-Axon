import type { LogFilters, LogRecord } from "./types";

export const defaultLogFilters: LogFilters = {
  search: "",
  level: "ALL",
  application: "ALL",
  event: "ALL",
  user: "ALL",
};

export function filterLogs(records: LogRecord[], filters: LogFilters) {
  const query = filters.search.trim().toLowerCase();

  return records.filter((record) => {
    const matchesSearch =
      !query ||
      [
        record.id,
        record.timestamp,
        record.level,
        record.userId ?? "",
        record.userLabel,
        record.ip ?? "",
        record.applicationName,
        record.applicationId,
        record.event,
        record.eventType,
        record.sentence,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);

    const matchesLevel = filters.level === "ALL" || record.level === filters.level;
    const matchesApplication =
      filters.application === "ALL" || record.applicationId === filters.application;
    const matchesEvent = filters.event === "ALL" || record.eventType === filters.event;
    const matchesUser = filters.user === "ALL" || record.userId === filters.user;

    return matchesSearch && matchesLevel && matchesApplication && matchesEvent && matchesUser;
  });
}

export function getFilterOptions(records: LogRecord[]) {
  const appMap = new Map<string, string>();
  const eventMap = new Map<string, string>();
  const userMap = new Map<string, string>();

  for (const record of records) {
    if (record.applicationId && !appMap.has(record.applicationId)) {
      appMap.set(record.applicationId, record.applicationName);
    }
    if (record.eventType && !eventMap.has(record.eventType)) {
      eventMap.set(record.eventType, record.event);
    }
    if (record.userId && !userMap.has(record.userId)) {
      userMap.set(record.userId, record.userLabel);
    }
  }

  return {
    applications: Array.from(appMap.entries())
      .sort(([, a], [, b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label })),
    events: Array.from(eventMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label })),
    users: Array.from(userMap.entries())
      .sort(([, a], [, b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label })),
  };
}
