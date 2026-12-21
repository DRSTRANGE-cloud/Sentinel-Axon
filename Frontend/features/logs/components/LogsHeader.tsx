"use client";

import { Copy, History, Loader2 } from "lucide-react";
import { RefreshButton } from "@/components/ui/RefreshButton";

interface LogsHeaderProps {
  isRefreshing: boolean;
  lastUpdated: string | null;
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
          className="inline-flex items-center gap-1.5 border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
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
          className="inline-flex items-center gap-1.5 border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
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
            className="inline-flex items-center gap-1.5 border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:border-accent"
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
      <RefreshButton onRefresh={onRefresh} isRefreshing={isRefreshing} lastUpdated={lastUpdated} />
    </div>
  );
}
