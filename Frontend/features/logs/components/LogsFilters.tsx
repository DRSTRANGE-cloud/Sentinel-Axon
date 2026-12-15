"use client";

import { Search } from "lucide-react";
import type { LogFilters, LogLevel } from "@/features/logs";

const levels: Array<"ALL" | LogLevel> = ["ALL", "UNKNOWN", "DEBUG", "INFO", "WARN", "ERROR", "CRITICAL"];

interface LogsFiltersProps {
  filters: LogFilters;
  applications: string[];
  events: Array<{ value: string; label: string }>;
  onChange: (filters: LogFilters) => void;
}

export function LogsFilters({ filters, applications, events, onChange }: LogsFiltersProps) {
  return (
    <section className="pane p-3 grid grid-cols-1 lg:grid-cols-[minmax(20rem,1fr)_10rem_13rem_13rem] gap-3 items-end">
      <label className="flex flex-col gap-1 min-w-0">
        <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted">
          Search
        </span>
        <span className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            value={filters.search}
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
            placeholder="Search timestamp, source, event, message..."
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
        options={["ALL", ...applications]}
        onChange={(value) => onChange({ ...filters, application: value })}
      />
      <FilterSelect
        label="Event"
        value={filters.event}
        options={[{ value: "ALL", label: "ALL" }, ...events]}
        onChange={(value) => onChange({ ...filters, event: value })}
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
  options: Array<string | { value: string; label: string }>;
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
          return <option key={item.value} value={item.value}>
            {item.label}
          </option>
        })}
      </select>
    </label>
  );
}
