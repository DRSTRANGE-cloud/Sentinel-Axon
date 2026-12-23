"use client";

import { RefreshCw } from "lucide-react";
import { formatIstTime } from "@/lib/time";

interface RefreshButtonProps {
  onRefresh: () => void | Promise<unknown>;
  isRefreshing: boolean;
  lastUpdated: string | null;
}

export function RefreshButton({ onRefresh, isRefreshing, lastUpdated }: RefreshButtonProps) {
  const formatted = lastUpdated
    ? lastUpdated.endsWith("IST")
      ? lastUpdated
      : formatIstTime(lastUpdated)
    : null;

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      <p className="font-mono text-[11px] text-text-muted whitespace-nowrap">
        {formatted ? `Updated ${formatted}` : "Connecting…"}
      </p>
      <button
        type="button"
        onClick={() => void onRefresh()}
        disabled={isRefreshing}
        className="inline-flex min-h-[40px] items-center gap-2 border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:h-8"
      >
        <RefreshCw className={`h-3.5 w-3.5 text-accent ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`} />
        {isRefreshing ? "Refreshing" : "Refresh"}
      </button>
    </div>
  );
}
