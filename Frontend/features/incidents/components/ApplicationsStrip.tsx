"use client";

import { useState } from "react";
import type { ApplicationInfo } from "@/features/applications/hooks";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatIstTimestamp, timeAgo } from "@/lib/time";

interface ApplicationsStripProps {
  applications: ApplicationInfo[];
  workspaceNames: Map<string, string>;
  openCounts: Map<string, number> | null;
  selectedAppId: string;
  isLoading: boolean;
  onSelect: (appId: string) => void;
}

export function ApplicationsStrip({
  applications,
  workspaceNames,
  openCounts,
  selectedAppId,
  isLoading,
  onSelect,
}: ApplicationsStripProps) {
  const [expanded, setExpanded] = useState(true);
  const showWorkspace = workspaceNames.size > 1;
  const activeCount = applications.filter((app) => !app.revoked_at && app.status === "active").length;
  const revokedCount = applications.length - activeCount;

  return (
    <section aria-label="Monitored applications" className="pane">
      <div className="pane-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-sm font-semibold text-foreground">Monitored applications</h2>
          <span className="font-mono text-xs text-text-muted">{applications.length}</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-text-muted">
            {activeCount} active · {revokedCount} revoked
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-[40px] border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:border-accent sm:min-h-0 sm:h-7"
          >
            {expanded ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {!expanded ? null : isLoading && applications.length === 0 ? (
        <div className="p-4">
          <Skeleton rows={2} />
        </div>
      ) : applications.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title="No applications registered"
            description="Connected applications will appear here once registered in this workspace."
          />
        </div>
      ) : (
        <div className="scroll-shadow-x overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border bg-[#0f1318] text-[10px] font-bold uppercase tracking-wider text-text-muted">
              <tr>
                {["Application", "State", "Events · 24h", "Open incidents", "Last event", "Key"].map((name) => (
                  <th key={name} className="whitespace-nowrap px-4 py-3">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252b32]">
              {applications.map((app) => {
                const isRevoked = Boolean(app.revoked_at) || app.status !== "active";
                const isSelected = selectedAppId === app.id;
                const rawOpenCount = openCounts === null ? null : (openCounts.get(app.id) ?? 0);
                const openHasAlerts = rawOpenCount !== null && rawOpenCount > 0;
                const workspaceName = workspaceNames.get(app.workspace_id) ?? app.workspace_id;
                const metaLine = showWorkspace
                  ? `${app.environment} · ${workspaceName}`
                  : app.environment;

                const toggleSelect = () => onSelect(isSelected ? "" : app.id);

                return (
                  <tr
                    key={app.id}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    onClick={toggleSelect}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        toggleSelect();
                      }
                    }}
                    className={`cursor-pointer border-l-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                      isSelected
                        ? "border-l-accent bg-accent/10 hover:bg-accent/15"
                        : "border-l-transparent hover:bg-surface-raised"
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{app.name}</div>
                      <div className="mt-0.5 text-xs text-text-muted">{metaLine}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                          isRevoked
                            ? "border-severity-high/50 bg-severity-high/10 text-severity-high"
                            : "border-severity-low/50 bg-severity-low/10 text-severity-low"
                        }`}
                      >
                        {isRevoked ? "Revoked" : "Active"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-foreground">
                      {app.events_24h}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 font-mono text-xs ${
                        openHasAlerts ? "text-accent" : "text-foreground"
                      }`}
                    >
                      {rawOpenCount === null ? "—" : rawOpenCount}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {app.last_event_at ? (
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-foreground">{timeAgo(app.last_event_at)}</span>
                          <span className="font-mono text-xs text-text-muted">
                            {formatIstTimestamp(app.last_event_at)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-text-muted">No events yet</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-text-muted">
                      {app.api_key_prefix || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
