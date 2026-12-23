"use client";

import { CheckCircle2, SlidersHorizontal } from "lucide-react";
import type { CoverageFocus, CoverageModel } from "../coverage";

interface CoverageInsightsProps {
  model: CoverageModel;
  focus: CoverageFocus;
  setFocus: (next: CoverageFocus) => void;
  changeCount: number;
  onEditRules: () => void;
}

export function CoverageInsights({
  model,
  focus,
  setFocus,
  changeCount,
  onEditRules,
}: CoverageInsightsProps) {
  const toggleScenario = (id: string) => {
    setFocus(focus?.kind === "scenario" && focus.id === id ? null : { kind: "scenario", id });
  };
  const toggleRule = (id: string) => {
    setFocus(focus?.kind === "rule" && focus.id === id ? null : { kind: "rule", id });
  };

  return (
    <aside className="space-y-3" aria-label="Coverage insights" data-tour="lab-coverage-insights">
      {/* Compact sandbox status line */}
      <div className="pane flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <span className="truncate font-medium text-text-muted">
          {changeCount > 0 ? (
            <>
              Sandbox:{" "}
              <span className="font-mono font-semibold text-severity-medium">
                {changeCount} {changeCount === 1 ? "edit" : "edits"}
              </span>
            </>
          ) : (
            "Deployed defaults"
          )}
        </span>
        <button
          type="button"
          onClick={onEditRules}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 border border-border bg-background px-2 py-1 text-[11px] font-medium text-accent transition-colors hover:border-accent sm:min-h-0"
        >
          <SlidersHorizontal className="h-3 w-3" />
          Edit rules
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:grid-cols-1">
        <InsightCard
          title="Malicious with no coverage"
          count={model.uncoveredMalicious.length}
          tone="critical"
          items={model.uncoveredMalicious.map((s) => ({
            key: s.id,
            label: s.name,
            mutedId: s.id,
            active: focus?.kind === "scenario" && focus.id === s.id,
            onClick: () => toggleScenario(s.id),
          }))}
        />
        <InsightCard
          title="Rules that never fire"
          count={model.neverFiringRules.length}
          tone="warn"
          items={model.neverFiringRules.map((r) => ({
            key: r.rule_id,
            label: r.name,
            mutedId: r.rule_id,
            active: focus?.kind === "rule" && focus.id === r.rule_id,
            onClick: () => toggleRule(r.rule_id),
          }))}
        />
        <InsightCard
          title="Covered by only one rule"
          count={model.singleRuleScenarios.length}
          tone="neutral"
          items={model.singleRuleScenarios.map((s) => ({
            key: s.id,
            label: s.name,
            mutedId: s.fired_rules[0],
            active: focus?.kind === "scenario" && focus.id === s.id,
            onClick: () => toggleScenario(s.id),
          }))}
        />
      </div>
    </aside>
  );
}

function InsightCard({
  title,
  count,
  tone,
  items,
}: {
  title: string;
  count: number;
  tone: "critical" | "warn" | "neutral";
  items: Array<{
    key: string;
    label: string;
    mutedId: string;
    active: boolean;
    onClick: () => void;
  }>;
}) {
  const badgeTone =
    count === 0
      ? "border-severity-low/50 bg-severity-low/10 text-severity-low"
      : tone === "critical"
        ? "border-severity-critical/50 bg-severity-critical/10 text-severity-critical"
        : tone === "warn"
          ? "border-severity-medium/50 bg-severity-medium/10 text-severity-medium"
          : "border-border bg-background text-foreground";

  return (
    <section className="pane space-y-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-xs font-semibold text-foreground">{title}</h3>
        <span className={`shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none ${badgeTone}`}>
          {count}
        </span>
      </div>
      {count === 0 ? (
        <p className="inline-flex items-center gap-1.5 text-xs text-severity-low">
          <CheckCircle2 className="h-3.5 w-3.5" />
          None
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={item.active}
              onClick={item.onClick}
              className={`max-w-full rounded-sm border px-2 py-1 text-left text-[11px] font-normal leading-snug break-words whitespace-normal transition-colors ${
                item.active
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-border bg-background text-foreground hover:border-accent/60"
              }`}
            >
              <span>{item.label}</span>{" "}
              <span className={`font-mono text-[10px] ${item.active ? "text-accent/80" : "text-text-muted"}`}>
                {item.mutedId}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
