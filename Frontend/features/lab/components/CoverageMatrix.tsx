"use client";

import { Fragment, useMemo, useState } from "react";
import type { CoverageFocus, CoverageModel } from "../coverage";
import type { ScenarioRun } from "../types";

interface CoverageMatrixProps {
  model: CoverageModel;
  focus: CoverageFocus;
  setFocus: (next: CoverageFocus) => void;
  isModified: boolean;
}

const GROUPS: Array<{ key: ScenarioRun["label"]; title: string }> = [
  { key: "malicious", title: "Malicious" },
  { key: "benign", title: "Benign" },
  { key: "observe", title: "Observe-only" },
];

function heatClass(points: number | null, firedAnywhere: boolean): string {
  if (points !== null) {
    if (points >= 35) return "bg-accent border border-accent";
    if (points >= 15) return "bg-accent/55 border border-accent/70";
    return "bg-accent/25 border border-accent/50";
  }
  if (firedAnywhere) return "bg-transparent border border-accent rounded-full";
  return "";
}

function outcomeChip(scenario: ScenarioRun): { label: string; tone: string } {
  if (scenario.detected) {
    const label = `Detected ${scenario.severity ?? ""} ${scenario.score}`.trim();
    if (scenario.label === "malicious") {
      return { label, tone: "border-severity-low/50 bg-severity-low/10 text-severity-low" };
    }
    if (scenario.label === "benign") {
      return { label, tone: "border-severity-critical/50 bg-severity-critical/10 text-severity-critical" };
    }
    return { label, tone: "border-border bg-background/40 text-text-muted" };
  }
  if (scenario.label === "benign") {
    return { label: "No incident", tone: "border-severity-low/50 bg-severity-low/10 text-severity-low" };
  }
  if (scenario.label === "malicious") {
    return { label: "No incident", tone: "border-severity-critical/50 bg-severity-critical/10 text-severity-critical" };
  }
  return { label: "No incident", tone: "border-border bg-background/40 text-text-muted" };
}

export function CoverageMatrix({ model, focus, setFocus, isModified }: CoverageMatrixProps) {
  const [hovered, setHovered] = useState<{ scenarioId: string; ruleId: string } | null>(null);
  const { singleRules, windowRules, orderedRules, ruleMap, scenarios, cellData } = model;

  const hasFocus = focus !== null;
  const focusedScenarioId = focus?.kind === "scenario" ? focus.id : null;
  const focusedRuleId = focus?.kind === "rule" ? focus.id : null;

  const hoveredInfo = useMemo(() => {
    if (!hovered) return null;
    const rule = ruleMap.get(hovered.ruleId);
    const cell = cellData.get(`${hovered.scenarioId}:${hovered.ruleId}`);
    if (!rule || !cell) return null;
    const pts = cell.topPoints ?? 0;
    return `${rule.rule_id} ${rule.name} · ${pts} pts · fired on ${cell.firedCount} ${cell.firedCount === 1 ? "event" : "events"}`;
  }, [hovered, ruleMap, cellData]);

  const minTableWidth = 220 + orderedRules.length * 30 + 132;

  return (
    <section className="pane min-w-0" aria-label="Rule coverage heatmap" data-tour="lab-coverage">
      <div className="pane-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Coverage heatmap</h2>
          <p className="text-[11px] text-text-muted">
            {hoveredInfo ?? `Showing ${isModified ? "sandbox settings" : "deployed defaults"} · hover or focus a cell for details.`}
          </p>
        </div>
        {hasFocus ? (
          <button
            type="button"
            onClick={() => setFocus(null)}
            className="min-h-10 shrink-0 text-[11px] font-medium text-accent hover:underline sm:min-h-0"
          >
            Clear focus
          </button>
        ) : null}
      </div>

      {/* Bidirectional scroll container limited to viewport height so sticky header row & first column work at every width */}
      <div className="scroll-shadow-x max-h-[calc(100vh-17rem)] overflow-auto">
        <table
          className="w-full border-collapse text-left text-[10px]"
          style={{ minWidth: minTableWidth }}
        >
          <thead className="sticky top-0 z-20 bg-[#0f1318]">
            <tr className="border-b border-border/70 text-[9px] font-semibold uppercase tracking-wider text-text-muted">
              <th className="sticky left-0 z-30 w-[220px] min-w-[220px] border-r border-border bg-[#0f1318] px-3 py-1.5" />
              <th
                colSpan={singleRules.length}
                className="bg-surface-raised/40 px-1 py-1.5 text-center whitespace-nowrap"
              >
                Single-event S1–S{singleRules.length}
              </th>
              <th
                colSpan={windowRules.length}
                className="border-l border-border bg-accent/5 px-1 py-1.5 text-center text-accent/90 whitespace-nowrap"
              >
                Windowed W1–W{windowRules.length}
              </th>
              <th className="border-l border-border px-2.5 py-1.5 text-right whitespace-nowrap">
                Outcome
              </th>
            </tr>
            <tr className="border-b border-border font-mono text-[9px] text-text-muted">
              <th className="sticky left-0 z-30 w-[220px] min-w-[220px] border-r border-border bg-[#0f1318] px-3 py-1.5 font-sans uppercase tracking-wider">
                Scenario
              </th>
              {orderedRules.map((rule, idx) => {
                const isColHighlighted = hovered?.ruleId === rule.rule_id || focusedRuleId === rule.rule_id;
                const isGroupStart = idx === singleRules.length;
                return (
                  <th
                    key={rule.rule_id}
                    title={rule.name}
                    className={`min-w-[30px] px-1 py-1.5 text-center whitespace-nowrap ${
                      isGroupStart ? "border-l border-border" : ""
                    } ${
                      isColHighlighted
                        ? "bg-accent/20 text-accent"
                        : idx >= singleRules.length
                          ? "bg-accent/5"
                          : ""
                    }`}
                  >
                    {rule.rule_id}
                  </th>
                );
              })}
              <th className="min-w-[132px] border-l border-border px-2.5 py-1.5 text-right font-sans uppercase tracking-wider whitespace-nowrap">
                Result
              </th>
            </tr>
          </thead>

          <tbody>
            {GROUPS.map((group) => {
              const groupScenarios = scenarios.filter((s) => s.label === group.key);
              if (!groupScenarios.length) return null;
              return (
                <Fragment key={group.key}>
                  <tr className="border-y border-border bg-surface-raised/60">
                    <th
                      scope="rowgroup"
                      className="sticky left-0 z-10 whitespace-nowrap border-r border-border bg-surface-raised px-3 py-1 font-sans text-[10px] font-bold uppercase tracking-wider text-text-muted"
                    >
                      {group.title}{" "}
                      <span className="font-mono font-normal text-text-muted/80">
                        ({groupScenarios.length})
                      </span>
                    </th>
                    <td colSpan={orderedRules.length + 1} className="bg-surface-raised/60" />
                  </tr>

                  {groupScenarios.map((scenario) => {
                    const chip = outcomeChip(scenario);
                    const isRowFocused = hovered?.scenarioId === scenario.id || focusedScenarioId === scenario.id;
                    const dimmed = focusedScenarioId !== null && focusedScenarioId !== scenario.id;
                    return (
                      <tr
                        key={scenario.id}
                        className={`border-b border-[#252b32] transition-opacity ${
                          isRowFocused ? "bg-surface-raised/80" : "bg-surface hover:bg-surface-raised/40"
                        } ${dimmed ? "opacity-35" : "opacity-100"}`}
                      >
                        <th
                          scope="row"
                          title={scenario.name}
                          className={`sticky left-0 z-10 w-[220px] min-w-[220px] border-r border-border px-3 py-1.5 font-sans text-[11px] font-medium text-foreground ${
                            isRowFocused ? "bg-surface-raised" : "bg-surface"
                          }`}
                        >
                          {scenario.name}
                        </th>

                        {orderedRules.map((rule, idx) => {
                          const cell = cellData.get(`${scenario.id}:${rule.rule_id}`) ?? {
                            topPoints: null,
                            firedCount: 0,
                            firedAnywhere: false,
                          };
                          const isColFocused = hovered?.ruleId === rule.rule_id || focusedRuleId === rule.rule_id;
                          const colDimmed = focusedRuleId !== null && focusedRuleId !== rule.rule_id;
                          const isGroupStart = idx === singleRules.length;
                          const aria = `${scenario.name}, ${rule.rule_id} ${rule.name}: ${cell.topPoints ?? 0} points, fired on ${cell.firedCount} events`;

                          return (
                            <td
                              key={rule.rule_id}
                              tabIndex={0}
                              aria-label={aria}
                              title={`${rule.name} · ${cell.topPoints ?? 0} pts · fired on ${cell.firedCount} events`}
                              onMouseEnter={() => setHovered({ scenarioId: scenario.id, ruleId: rule.rule_id })}
                              onMouseLeave={() => setHovered(null)}
                              onFocus={() => setHovered({ scenarioId: scenario.id, ruleId: rule.rule_id })}
                              onBlur={() => setHovered(null)}
                              className={`h-7 px-1 text-center outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent ${
                                isGroupStart ? "border-l border-border" : ""
                              } ${
                                isColFocused || isRowFocused
                                  ? "bg-accent/10"
                                  : idx >= singleRules.length
                                    ? "bg-accent/[0.03]"
                                    : ""
                              } ${colDimmed ? "opacity-25" : ""}`}
                            >
                              {cell.topPoints !== null || cell.firedAnywhere ? (
                                <span
                                  className={`inline-block h-3.5 w-3.5 rounded-[2px] ${heatClass(cell.topPoints, cell.firedAnywhere)}`}
                                />
                              ) : (
                                <span className="inline-block h-1 w-1 rounded-full bg-border" />
                              )}
                            </td>
                          );
                        })}

                        <td className="border-l border-border px-2.5 py-1 text-right whitespace-nowrap">
                          <span className={`inline-flex rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-semibold leading-none ${chip.tone}`}>
                            {chip.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Plain legend: small swatch squares + muted text, no filled background */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-4 py-2 text-[10px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px] border border-accent bg-accent" />
          35+ pts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px] border border-accent/70 bg-accent/55" />
          15–34 pts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px] border border-accent/50 bg-accent/25" />
          &lt;15 pts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full border border-accent" />
          Fired outside top incident
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-1 w-1 rounded-full bg-border" />
          Did not fire
        </span>
      </div>
    </section>
  );
}
