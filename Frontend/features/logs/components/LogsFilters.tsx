"use client";

import { Search } from "lucide-react";
import type { LogFilters, LogLevel } from "@/features/logs";

const levels: Array<"ALL" | LogLevel> = ["ALL", "INFO", "WARN", "ERROR", "CRITICAL", "DEBUG", "UNKNOWN"];

interface Option {
  value: string;
  label: string;
}

interface LogsFiltersProps {
  filters: LogFilters;
  applications: Option[];
  events: Option[];
  users: Option[];
  onChange: (filters: LogFilters) => void;
}

export function LogsFilters({ filters, applications, events, users, onChange }: LogsFiltersProps) {
  return (
    <section className="pane grid grid-cols-1 items-end gap-3 p-3 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1fr)_7.5rem_10.5rem_10.5rem_10.5rem]">
      <label className="flex min-w-0 flex-col gap-1 sm:col-span-2 xl:col-span-1">
        <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">
          Search
        </span>
        <span className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            value={filters.search}
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
            placeholder="Search user, event, IP, details..."
            className="h-9 w-full bg-background border border-border pl-9 pr-3 font-sans text-xs text-foreground placeholder:text-text-muted focus:outline-none focus:border-accent"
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
        label="Application"
        value={filters.application}
        options={[{ value: "ALL", label: "ALL" }, ...applications]}
        onChange={(value) => onChange({ ...filters, application: value })}
      />
      <FilterSelect
        label="Event"
        value={filters.event}
        options={[{ value: "ALL", label: "ALL" }, ...events]}
        onChange={(value) => onChange({ ...filters, event: value })}
      />
      <FilterSelect
        label="User"
        value={filters.user}
        options={[{ value: "ALL", label: "ALL" }, ...users]}
        onChange={(value) => onChange({ ...filters, user: value })}
      />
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
  options: Array<string | Option>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 bg-background border border-border px-2 font-sans text-xs text-foreground focus:outline-none focus:border-accent"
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
