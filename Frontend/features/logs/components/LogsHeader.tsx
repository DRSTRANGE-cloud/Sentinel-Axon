"use client";

import { RefreshCw } from "lucide-react";

interface LogsHeaderProps {
  isLoading: boolean;
  lastUpdated: string | null;
  onRefresh: () => void;
}

export function LogsHeader({ isLoading, lastUpdated, onRefresh }: LogsHeaderProps) {
  return (
    <div className="flex items-center justify-end gap-4 border-b border-border pb-2">
      <p className="text-xs text-text-muted">
        <span className="text-text-muted">Polling</span>
        {lastUpdated ? <span> · Updated {lastUpdated}</span> : <span> · Connecting</span>}
      </p>
      <button
        type="button"
        onClick={onRefresh}
        disabled={isLoading}
        className="flex items-center gap-2 border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        <RefreshCw className={`h-3.5 w-3.5 text-accent ${isLoading ? "animate-spin" : ""}`} />
        {isLoading ? "Refreshing" : "Refresh"}
      </button>
    </div>
  );
}
