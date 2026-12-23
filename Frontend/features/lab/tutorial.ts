export type LabTourTab = "scenarios" | "impact" | "coverage" | "replay";

export interface LabTourStep {
  id: string;
  target: string;
  title: string;
  body: string;
  tip?: string;
  tab?: LabTourTab;
}

export const LAB_TOUR_STORAGE_KEY = "sentinel_axon_lab_tour_done_v2";

export const LAB_TOUR_STEPS: LabTourStep[] = [
  {
    id: "welcome",
    target: '[data-tour="lab-header"]',
    title: "Welcome to Detection Lab",
    body: "Detection Lab is a read-only sandbox for testing Sentinel Axon's detection rules. Changes you make here never modify production rules, stored incidents, or live event scoring.",
    tip: "Watch the status chip in the top right — scenarios re-evaluate automatically whenever you edit a rule.",
  },
  {
    id: "scope",
    target: '[data-tour="lab-scope"]',
    title: "Application scope",
    body: "Pick a registered application to scope the Incident replay tab to that app's stored incidents. Scenario evaluation, rule impact, and coverage always run against the global shipped rule library.",
  },
  {
    id: "rules",
    target: '[data-tour="lab-rules"]',
    title: "Rule configuration",
    body: "Edit point values, time windows, hit count thresholds, or switch any rule off. Modified fields turn amber so you can spot experimental values immediately.",
    tip: "Raise W1 points or turn a rule off to see how precision and recall shift in real time.",
  },
  {
    id: "changes",
    target: '[data-tour="lab-changes"]',
    title: "Sandbox changes",
    body: "Every experimental edit is tracked here as a readable diff against the deployed default. Use Revert on any row to undo a single change, or Clear all to start fresh.",
  },
  {
    id: "metrics",
    target: '[data-tour="lab-metrics"]',
    title: "Live metrics bar",
    body: "These four summary cards stay pinned above the tabs so you can always see recall, precision, missed attacks, and false alarms — along with whether your latest edits made them better or worse.",
  },
  {
    id: "scenarios",
    target: '[data-tour="lab-results"]',
    tab: "scenarios",
    title: "Scenarios tab",
    body: "Compare deployed rules against your sandbox across every authored attack, benign, and observe-only scenario. Green marks caught attacks or quiet benign traffic; red flags misses or false alarms.",
    tip: "Click any scenario row to expand its event timeline and see exactly which rules fired.",
  },
  {
    id: "impact",
    target: '[data-tour="lab-impact"]',
    tab: "impact",
    title: "Rule impact tab",
    body: "Rule impact disables each enabled rule one at a time on top of your current sandbox settings. It highlights which rules prevent missed attacks, remove false alarms, tune severity, or never fire in the library.",
  },
  {
    id: "coverage",
    target: '[data-tour="lab-coverage-workspace"]',
    tab: "coverage",
    title: "Coverage heatmap & insights",
    body: "The heatmap takes the full right column so every rule fits side by side at laptop widths, shaded by points contributed to the top incident. The left rail swaps in coverage insights—uncovered malicious scenarios, rules that never fire, and single-rule coverage—plus a quick link back to Edit rules.",
    tip: "Click any insight chip in the left rail to highlight matching rows or columns in the heatmap.",
  },
  {
    id: "replay",
    target: '[data-tour="lab-replay"]',
    tab: "replay",
    title: "Incident replay tab",
    body: "Select a real stored incident and re-score its recorded events using your sandbox rules. Replay is strictly read-only and never modifies the original incident.",
  },
];

export function hasCompletedLabTour(): boolean {
  try {
    return window.localStorage.getItem(LAB_TOUR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markLabTourCompleted(): void {
  try {
    window.localStorage.setItem(LAB_TOUR_STORAGE_KEY, "1");
  } catch {
    // Ignore storage failures (e.g. private browsing restrictions).
  }
}
