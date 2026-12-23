import type { RuleInfo, RunSet, ScenarioRun } from "./types";

export interface CoverageCell {
  topPoints: number | null;
  firedCount: number;
  firedAnywhere: boolean;
}

export type CoverageFocus =
  | { kind: "scenario"; id: string }
  | { kind: "rule"; id: string }
  | null;

export interface CoverageModel {
  singleRules: RuleInfo[];
  windowRules: RuleInfo[];
  orderedRules: RuleInfo[];
  ruleMap: Map<string, RuleInfo>;
  scenarios: ScenarioRun[];
  uncoveredMalicious: ScenarioRun[];
  singleRuleScenarios: ScenarioRun[];
  neverFiringRules: RuleInfo[];
  cellData: Map<string, CoverageCell>;
  gapCount: number;
}

export function buildCoverageModel(rules: RuleInfo[], runSet: RunSet): CoverageModel {
  const singleRules = rules.filter((r) => r.kind === "single");
  const windowRules = rules.filter((r) => r.kind === "windowed");
  const orderedRules = [...singleRules, ...windowRules];
  const ruleMap = new Map(orderedRules.map((r) => [r.rule_id, r]));
  const scenarios = runSet.scenarios;

  const uncoveredMalicious = scenarios.filter(
    (s) => s.label === "malicious" && s.fired_rules.length === 0
  );
  const singleRuleScenarios = scenarios.filter((s) => s.fired_rules.length === 1);
  const neverFiringRules = orderedRules.filter(
    (r) => !scenarios.some((s) => s.fired_rules.includes(r.rule_id))
  );

  const cellData = new Map<string, CoverageCell>();
  for (const s of scenarios) {
    const topPointsByRule = new Map<string, number>();
    for (const r of s.rules) {
      topPointsByRule.set(r.rule_id, r.points);
    }
    const countsByRule = new Map<string, number>();
    for (const ev of s.timeline) {
      for (const f of ev.fired) {
        countsByRule.set(f.rule_id, (countsByRule.get(f.rule_id) ?? 0) + 1);
      }
    }
    for (const rule of orderedRules) {
      const firedCount = countsByRule.get(rule.rule_id) ?? 0;
      cellData.set(`${s.id}:${rule.rule_id}`, {
        topPoints: topPointsByRule.get(rule.rule_id) ?? null,
        firedCount,
        firedAnywhere: firedCount > 0 || s.fired_rules.includes(rule.rule_id),
      });
    }
  }

  return {
    singleRules,
    windowRules,
    orderedRules,
    ruleMap,
    scenarios,
    uncoveredMalicious,
    singleRuleScenarios,
    neverFiringRules,
    cellData,
    gapCount: uncoveredMalicious.length + neverFiringRules.length,
  };
}
