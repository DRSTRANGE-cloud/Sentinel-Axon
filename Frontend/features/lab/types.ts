export interface RuleInfo {
  rule_id: string;
  kind: "single" | "windowed";
  name: string;
  description: string;
  points: number;
  window_minutes: number | null;
  threshold: number | null;
}

export interface ParamInfo {
  name: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface ScenarioInfo {
  id: string;
  name: string;
  description: string;
  label: "malicious" | "benign" | "observe";
  known_limitation: string | null;
}

export interface Catalog {
  rules: RuleInfo[];
  parameters: ParamInfo[];
  scenarios: ScenarioInfo[];
}

export interface FiredRule {
  rule_id: string;
  points: number;
}

export interface TimelineEvent {
  index: number;
  event_type: string;
  user: string | null;
  ip: string | null;
  offset_seconds: number;
  risk_points: number;
  fired: FiredRule[];
}

export interface Outcome {
  detected: boolean;
  score: number;
  severity: string | null;
  rules: FiredRule[];
  timeline: TimelineEvent[];
}

export interface ScenarioRun extends Outcome {
  id: string;
  name: string;
  description: string;
  label: "malicious" | "benign" | "observe";
  known_limitation: string | null;
  fired_rules: string[];
  event_count: number;
  matches_shipped_behavior: boolean;
}

export interface Metrics {
  true_positives: number;
  false_negatives: number;
  false_positives: number;
  true_negatives: number;
  precision: number | null;
  recall: number | null;
  scored_scenarios: number;
  excluded_observe_only: number;
}

export interface RunSet {
  scenarios: ScenarioRun[];
  metrics: Metrics;
}

export interface Change {
  id: string;
  name: string;
  label: string;
  direction: "up" | "down" | "rescored";
  before: { detected: boolean; severity: string | null; score: number };
  after: { detected: boolean; severity: string | null; score: number };
}

export interface SimulateResponse {
  baseline: RunSet;
  modified: RunSet | null;
  changes: Change[];
}

export interface ImpactRow {
  rule_id: string;
  name: string;
  already_disabled: boolean;
  fires_in_library: boolean;
  scenarios_fired: number;
  events_affected: number;
  points_contributed: number;
  scenarios_changed: number;
  malicious_missed: string[];
  severity_lowered: string[];
  false_positives_removed: string[];
  changes_outcome: boolean;
  role: string;
}

export interface ReplayResponse {
  incident: { id: string; subject: string | null; stored_score: number; stored_severity: string; event_count: number };
  baseline: Outcome;
  modified: Outcome | null;
  baseline_matches_stored: boolean;
  note: string;
}

export interface RuleEdit {
  points?: number;
  window_minutes?: number;
  threshold?: number;
}

export interface Edits {
  rules: Record<string, RuleEdit>;
  disabled: string[];
  params: Record<string, number>;
}

export interface OverridesPayload {
  rules?: Record<string, RuleEdit>;
  disabled_rules?: string[];
  [parameter: string]: unknown;
}
