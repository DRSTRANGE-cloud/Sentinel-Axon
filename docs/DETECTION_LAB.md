# Detection Lab

A read-only sandbox for the deterministic rules engine. It answers "what would this rule change do?" without touching real data.

## What it does

- **Scenarios:** 15 authored scenarios (8 attacks, 4 normal-traffic cases, 3 observe-only) run through the same engine that scores real events. Each has a declared expectation, and two are documented limitations: a slow brute force the rules miss, and a shared-office network they falsely flag.
- **What-if:** change any rule's points, window or threshold, switch rules off, or change the incident threshold. Results update against the deployed behavior, with precision, recall, missed attacks and false alarms.
- **Ablation:** switch each rule off in turn and see which scenarios change.
- **Replay:** re-run one stored incident's own evidence under changed rules. This is the only part that reads real data, and it only reads.

## Safety guarantees

- No endpoint writes. `tests/test_lab_database.py` counts rows in every table before and after calling all lab endpoints.
- Production scoring is unchanged. The engine gained an optional `config` argument defaulting to today's values. `tests/test_rule_config_equivalence.py` compares it with a frozen copy of the original engine over 12,000 randomized events.
- The simulator mirrors the real incident-forming logic in memory. The same database test pushes every scenario through the real ingestion path and requires identical scores, severities, rule breakdowns and per-event points.
- Analyst token required. Only the lab's own routes are exposed through the dashboard proxy, and incident replay stays workspace-scoped.
- No LLM is involved, so results are reproducible.

## API (all under `/v1/lab`)

| Route | Purpose |
|---|---|
| `GET /catalog` | Rules, tunable parameters, scenario list |
| `POST /simulate` | Run scenarios; optional `overrides` and `scenario_ids` |
| `GET /ablation` | Switch-one-rule-off table (cached) |
| `POST /incidents/{id}/replay` | Replay a stored incident under `overrides` |

## Adding a scenario

Add a builder and a `Scenario(...)` entry in `app/lab/scenarios.py` with its label and the behavior the shipped rules produce today. `tests/test_lab.py` fails if the declared expectation and the engine disagree.

## Limits

Results measure the rules against scenarios we wrote. They show how the rules behave, not real-world accuracy. Replay includes only the events linked to the incident, so its score can differ from the stored one.
