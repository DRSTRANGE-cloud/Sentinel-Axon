import { fetchEventLogs } from "./api";
import { filterLogs } from "./filter";
import { shortUserId } from "./format";
import type { LogFilters, LogRecord } from "./types";

const MAX_COPY_ROWS = 1000;
const PAGE_LIMIT = 200;

export function formatLogLine(record: LogRecord): string {
  const shortId = shortUserId(record.userId);
  const actor = shortId && record.userLabel !== shortId
    ? `${record.userLabel} (${shortId})`
    : record.userLabel;
  return [
    record.timestamp,
    record.level,
    record.eventType,
    actor,
    record.applicationName,
    record.ip ?? "no-ip",
    record.sentence,
  ].join(" | ");
}

export async function fetchAllMatchingLogs(params: {
  filters: LogFilters;
  appNames: Map<string, string>;
}): Promise<{ logs: LogRecord[]; totalMatching: number; truncated: boolean }> {
  const collected: LogRecord[] = [];
  let offset = 0;
  let total = Infinity;

  const eventType = params.filters.event === "ALL" ? undefined : params.filters.event;
  const applicationId = params.filters.application === "ALL" ? undefined : params.filters.application;
  const userIdentifier = params.filters.user === "ALL" ? undefined : params.filters.user;

  while (collected.length < MAX_COPY_ROWS && offset < total) {
    const batchSize = Math.min(PAGE_LIMIT, MAX_COPY_ROWS - collected.length);
    const page = await fetchEventLogs(batchSize, offset, eventType, applicationId, userIdentifier, params.appNames);
    total = page.total;
    if (!page.logs.length) break;
    collected.push(...page.logs);
    offset += page.logs.length;
  }

  const filtered = filterLogs(collected, params.filters);
  const truncated = total > MAX_COPY_ROWS && collected.length >= MAX_COPY_ROWS;
  return {
    logs: filtered,
    totalMatching: total === Infinity ? filtered.length : total,
    truncated,
  };
}

export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}
