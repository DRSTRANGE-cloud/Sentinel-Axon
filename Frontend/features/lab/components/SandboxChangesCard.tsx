"use client";

import { RotateCcw } from "lucide-react";
import { setParam, setRuleField, toggleDisabled } from "../overrides";
import type { Catalog, Edits, RuleEdit } from "../types";

interface SandboxChangesCardProps {
  catalog: Catalog;
  edits: Edits;
  onChange: (next: Edits) => void;
  onResetAll: () => void;
}

const fieldLabel: Record<keyof RuleEdit, string> = {
  points: "points",
  window_minutes: "window",
  threshold: "threshold",
};

export function SandboxChangesCard({ catalog, edits, onChange, onResetAll }: SandboxChangesCardProps) {
  const rows: Array<{ key: string; label: string; onRevert: () => void }> = [];

  for (const [ruleId, ruleEdit] of Object.entries(edits.rules)) {
    const base = catalog.rules.find((r) => r.rule_id === ruleId);
    if (!base) continue;
    for (const key of ["points", "window_minutes", "threshold"] as Array<keyof RuleEdit>) {
      const value = ruleEdit[key];
      const baseValue = base[key];
      if (value === undefined || baseValue === null || value === baseValue) continue;
      const suffix = key === "window_minutes" ? " min" : "";
      rows.push({
        key: `rule:${ruleId}:${key}`,
        label: `${ruleId} ${fieldLabel[key]} ${baseValue}${suffix} → ${value}${suffix}`,
        onRevert: () => onChange(setRuleField(edits, catalog, ruleId, key, null)),
      });
    }
  }

  for (const ruleId of edits.disabled) {
    rows.push({
      key: `disabled:${ruleId}`,
      label: `${ruleId} disabled`,
      onRevert: () => onChange(toggleDisabled(edits, ruleId)),
    });
  }

  for (const [paramName, value] of Object.entries(edits.params)) {
    const param = catalog.parameters.find((p) => p.name === paramName);
    if (!param || value === param.default) continue;
    rows.push({
      key: `param:${paramName}`,
      label: `${param.label} ${param.default} → ${value}`,
      onRevert: () => onChange(setParam(edits, catalog, paramName, null)),
    });
  }

  return (
    <section className="pane overflow-hidden" aria-label="Sandbox changes" data-tour="lab-changes">
      <div className="pane-header flex items-center justify-between gap-2 px-3 py-2">
        <h2 className="text-xs font-semibold text-foreground">
          Sandbox changes{rows.length ? ` (${rows.length})` : ""}
        </h2>
        {rows.length > 0 ? (
          <button
            type="button"
            onClick={onResetAll}
            className="text-[11px] font-medium text-accent hover:underline"
          >
            Clear all
          </button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="px-3 py-3 text-xs text-text-muted">
          No edits yet. Change a rule to start an experiment.
        </p>
      ) : (
        <ul className="divide-y divide-border/70">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
              <span className="min-w-0 break-words font-mono text-[11px] text-severity-medium">
                {row.label}
              </span>
              <button
                type="button"
                onClick={row.onRevert}
                aria-label={`Revert ${row.label}`}
                title={`Revert ${row.label}`}
                className="inline-flex h-6 shrink-0 items-center gap-1 border border-border bg-background px-1.5 text-[10px] text-text-muted transition-colors hover:border-accent hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Revert
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
