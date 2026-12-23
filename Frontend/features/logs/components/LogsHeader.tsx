"use client";

import { Copy, History, Loader2, Pause, Radio } from "lucide-react";
import { RefreshButton } from "@/components/ui/RefreshButton";

interface LogsHeaderProps {
  isRefreshing: boolean;
  lastUpdated: string | null;
  live: boolean;
  onToggleLive: () => void;
  onRefresh: () => void | Promise<unknown>;
  onCopyText: () => void;
  onCopyJson: () => void;
  copying: "text" | "json" | null;
  copyMessage: string | null;
  canViewUserActivity?: boolean;
  onViewUserActivity?: () => void;
}

export function LogsHeader({
  isRefreshing,
  lastUpdated,
  live,
  onToggleLive,
  onRefresh,
  onCopyText,
  onCopyJson,
  copying,
  copyMessage,
  canViewUserActivity = false,
  onViewUserActivity,
}: LogsHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCopyText}
          disabled={copying !== null}
          className="inline-flex min-h-[40px] items-center gap-1.5 border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:h-8"
        >
          {copying === "text" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent motion-reduce:animate-none" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-accent" />
          )}
          Copy logs
        </button>
        <button
          type="button"
          onClick={onCopyJson}
          disabled={copying !== null}
          className="inline-flex min-h-[40px] items-center gap-1.5 border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:h-8"
        >
          {copying === "json" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent motion-reduce:animate-none" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-accent" />
          )}
          Copy JSON
        </button>
        {canViewUserActivity && onViewUserActivity ? (
          <button
            type="button"
            onClick={onViewUserActivity}
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-accent/50 bg-accent/10 px-3 text-xs font-semibold text-accent transition-colors hover:border-accent sm:min-h-0 sm:h-8"
          >
            <History className="h-3.5 w-3.5" />
            View user activity
          </button>
        ) : null}
        {copyMessage ? (
          <span role="status" className="text-xs text-accent">
            {copyMessage}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onToggleLive}
          aria-pressed={live}
          title={live ? "Pause live polling" : "Resume live polling"}
          className={`inline-flex min-h-[40px] items-center gap-1.5 border px-2.5 text-xs font-semibold transition-colors sm:min-h-0 sm:h-8 ${
            live
              ? "border-severity-low/50 bg-severity-low/10 text-severity-low hover:border-severity-low"
              : "border-border bg-surface text-text-muted hover:border-accent hover:text-foreground"
          }`}
        >
          {live ? (
            <Radio className="h-3.5 w-3.5 animate-pulse motion-reduce:animate-none" />
          ) : (
            <Pause className="h-3.5 w-3.5" />
          )}
          {live ? "Live" : "Paused"}
        </button>
        <RefreshButton onRefresh={onRefresh} isRefreshing={isRefreshing} lastUpdated={lastUpdated} />
      </div>
    </div>
  );
}
