export interface LabTourStep {
  id: string;
  target: string;
  title: string;
  body: string;
}

export const LAB_TOUR_STORAGE_KEY = "sentinel_axon_lab_tour_done_v1";

export const LAB_TOUR_STEPS: LabTourStep[] = [
  {
    id: "intro",
    target: '[data-tour="lab-header"]',
    title: "Welcome to Detection Lab",
    body: "Detection Lab is an isolated, read-only sandbox. Experiment with detection settings against controlled scenarios without ever changing production rules, thresholds, or stored events.",
  },
  {
    id: "scope",
    target: '[data-tour="lab-scope"]',
    title: "Application scope",
    body: "Pick a registered application to filter Stored Incident Replay to that app. Scenario evaluation and rule ablation currently run against the global shipped rule library (per-app rule overrides are not stored by the backend).",
  },
  {
    id: "rules",
    target: '[data-tour="lab-rules"]',
    title: "Rule configuration",
    body: "Adjust point values, time windows, hit counts, or switch a rule off. Amber fields differ from the deployed defaults. Click Reset at any time to return to baseline values.",
  },
  {
    id: "evaluate",
    target: '[data-tour="lab-run"]',
    title: "Scenario evaluation",
    body: "Run evaluation tests your sandbox rules against authored attack and normal-traffic scenarios. It shows how rules behave on those specific cases—not real-world detection accuracy.",
  },
  {
    id: "results",
    target: '[data-tour="lab-results"]',
    title: "Reading the results",
    body: "Track Caught (real attack flagged), Missed (attack missed), False alarm (normal traffic flagged), and Quiet (normal traffic ignored). Click any row to inspect its event timeline and fired rules.",
  },
  {
    id: "advanced",
    target: '[data-tour="lab-advanced"]',
    title: "Advanced tools",
    body: "Expand Stored Incident Replay to re-score a real incident read-only, or Rule Ablation to see which rules uniquely catch each attack. Extra thresholds live under Advanced thresholds & extras in the left panel.",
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
