"use client";

import { Search, X } from "lucide-react";
import type { LogFilters, TimeRangePreset } from "@/features/logs";

const levels: Array<LogFilters["level"]> = ["ALL", "INFO", "WARN", "ERROR", "CRITICAL"];
const timeRanges: Array<{ value: TimeRangePreset; label: string }> = [
  { value: "1h", label: "Last 1h" },
  { value: "24h", label: "Last 24h" },
  { value: "7d", label: "Last 7d" },
  { value: "all", label: "All time" },
];

export interface FilterOption {
  value: string;
  label: string;
}

interface LogsFiltersProps {
  filters: LogFilters;
  applications: FilterOption[];
  events: FilterOption[];
  users: FilterOption[];
  ips: FilterOption[];
  onChange: (filters: LogFilters) => void;
  onClearAll: () => void;
}

export function LogsFilters({
  filters,
  applications,
  events,
  users,
  ips,
  onChange,
  onClearAll,
}: LogsFiltersProps) {
  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  const trimmedSearch = filters.search.trim();
  if (trimmedSearch.length >= 2) {
    activeChips.push({
      key: "q",
      label: `Search: "${trimmedSearch}"`,
      onRemove: () => onChange({ ...filters, search: "" }),
    });
  }
  if (filters.level !== "ALL") {
    activeChips.push({
      key: "level",
      label: `Level: ${filters.level}`,
      onRemove: () => onChange({ ...filters, level: "ALL" }),
    });
  }
  if (filters.timeRange !== "all") {
    const label = timeRanges.find((item) => item.value === filters.timeRange)?.label ?? filters.timeRange;
    activeChips.push({
      key: "time",
      label: `Time: ${label}`,
      onRemove: () => onChange({ ...filters, timeRange: "all" }),
    });
  }
  if (filters.application !== "ALL") {
    const label = applications.find((item) => item.value === filters.application)?.label ?? filters.application;
    activeChips.push({
      key: "app",
      label: `App: ${label}`,
      onRemove: () => onChange({ ...filters, application: "ALL" }),
    });
  }
  if (filters.event !== "ALL") {
    const label = events.find((item) => item.value === filters.event)?.label ?? filters.event;
    activeChips.push({
      key: "event",
      label: `Event: ${label}`,
      onRemove: () => onChange({ ...filters, event: "ALL" }),
    });
  }
  if (filters.user !== "ALL") {
    const label = users.find((item) => item.value === filters.user)?.label ?? filters.user;
    activeChips.push({
      key: "user",
      label: `User: ${label}`,
      onRemove: () => onChange({ ...filters, user: "ALL" }),
    });
  }
  if (filters.ip !== "ALL") {
    const label = ips.find((item) => item.value === filters.ip)?.label ?? filters.ip;
    activeChips.push({
      key: "ip",
      label: `IP: ${label}`,
      onRemove: () => onChange({ ...filters, ip: "ALL" }),
    });
  }

  return (
    <section className="pane space-y-3 p-3">
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(10rem,1.5fr)_repeat(6,minmax(0,1fr))]">
        <label className="col-span-2 flex min-w-0 flex-col gap-1 lg:col-span-3 xl:col-span-1">
          <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">
            Search
          </span>
          <span className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              value={filters.search}
              onChange={(event) => onChange({ ...filters, search: event.target.value })}
              placeholder="Search user, event, IP, metadata…"
              className="min-h-[40px] w-full border border-border bg-background pl-9 pr-3 font-sans text-xs text-foreground placeholder:text-text-muted focus:border-accent focus:outline-none sm:min-h-0 sm:h-9"
            />
          </span>
        </label>

        <FilterSelect
          label="Level"
          value={filters.level}
          options={levels}
          onChange={(value) => onChange({ ...filters, level: value as LogFilters["level"] })}
        />
        <FilterSelect
          label="Time range"
          value={filters.timeRange}
          options={timeRanges}
          onChange={(value) => onChange({ ...filters, timeRange: value as TimeRangePreset })}
        />
        <FilterSelect
          label="Application"
          value={filters.application}
          options={[{ value: "ALL", label: "All apps" }, ...applications]}
          onChange={(value) => onChange({ ...filters, application: value })}
        />
        <FilterSelect
          label="Event"
          value={filters.event}
          options={[{ value: "ALL", label: "All events" }, ...events]}
          onChange={(value) => onChange({ ...filters, event: value })}
        />
        <FilterSelect
          label="User"
          value={filters.user}
          options={[{ value: "ALL", label: "All users" }, ...users]}
          onChange={(value) => onChange({ ...filters, user: value })}
        />
        <FilterSelect
          label="IP"
          value={filters.ip}
          options={[{ value: "ALL", label: "All IPs" }, ...ips]}
          onChange={(value) => onChange({ ...filters, ip: value })}
        />
      </div>

      {trimmedSearch.length === 1 ? (
        <p className="text-[11px] text-text-muted">Type at least 2 characters to search all events.</p>
      ) : null}

      {activeChips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove filter ${chip.label}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-sm border border-accent/40 bg-accent/10 px-2 py-1 text-[11px] text-accent transition-colors hover:border-accent"
            >
              <span className="truncate">{chip.label}</span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          ))}
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] font-medium text-text-muted underline hover:text-foreground"
          >
            Clear all
          </button>
        </div>
      ) : null}
    </section>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<string | FilterOption>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-[40px] w-full min-w-0 border border-border bg-background px-2 font-sans text-xs text-foreground focus:border-accent focus:outline-none sm:min-h-0 sm:h-9"
      >
        {options.map((option) => {
          const item = typeof option === "string" ? { value: option, label: option } : option;
          return (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}
