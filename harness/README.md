# Sentinel scenario harness

This harness drives the local Handmade Haven HTTP API and checks the resulting Sentinel events and incidents against the expected-outcomes table in `HANDMADE_HAVEN_PATH/docs/sentinel-event-contract.md`.

**The results measure Sentinel against scenarios we wrote, not real-world detection accuracy.** They are repeatable scenario measurements, not a claim of real-world detection performance.

## Prerequisites

- Docker with Docker Compose v2.
- A local Handmade Haven checkout. Set `HANDMADE_HAVEN_PATH` to it; the default is `../Handmade-Haven` relative to the Sentinel-Axon repository root.
- Bash (Git Bash, WSL, or a Unix shell) to run `harness/run.sh`.
- The HH checkout must have `package.json` and `package-lock.json`. Its image uses Node 22, as required by HH's `engines` field.

The harness adds no files to Handmade Haven. Its Dockerfile copies only HH backend sources and package manifests; it does not copy HH's `.env`, frontend, `node_modules`, or uploads. Compose supplies local MongoDB/PostgreSQL URLs and test-only tokens. PayPal, email, and Groq credentials are not supplied.

## One-command local run

From the Sentinel-Axon repository root:

```bash
HANDMADE_HAVEN_PATH="/path/to/Handmade-Haven" bash ./harness/run.sh
```

The script creates a unique Compose project and empty MongoDB/PostgreSQL volumes, starts both apps, waits for HH `/` and Sentinel `/v1/health`, migrates Sentinel, seeds a synthetic workspace/application, prepares local fixture roles, enables the HH emitter, and runs the pytest scenario suite. It then runs `docker compose down -v`, removing both database volumes. Results remain under `harness/results/`.

The HH URL safety check accepts only `localhost`, `127.0.0.1`, or the `hh-backend` Compose service. There is no bypass option. The scenario runner sends requests to `http://hh-backend:5000`; the host-published ports are bound to loopback only.

HH has no public route for bootstrapping the first administrator. The harness registers all fixture users through HH HTTP, then promotes only that initial local admin in the disposable Mongo database. Seller and second-admin roles are assigned through HH's admin API while Sentinel telemetry is temporarily disabled. Telemetry is enabled before baseline or attack traffic starts.

## Results

`results/latest.json` contains each scenario's result, expected/fired rule IDs, severity, incident ID, application/link checks, and elapsed time from the last HH request until Sentinel returned the incident. `results/latest.md` provides the same summary in a table.

The baseline creates ordinary accounts, browses, places COD and paid orders, reviews a product, delivers seller-owned orders, and lists users once. It includes one wrong password. The baseline target is zero incidents. The attack suite covers the nine scenarios in the task, followed by application-key and Logs isolation checks.

S1 explicitly deferred W8, while scenario 9 expects W8. That case is retained as an assertion and will report a failure until the rule is implemented; the harness does not synthesize or infer W8. The ATO scenario also asserts all contract rules and severity, so any incomplete rule attribution appears in the result.

## Direct replay for a synthetic demo application

Install the runner dependencies, then set `SENTINEL_ANALYST_TOKEN` (or `ANALYST_API_TOKEN`) so the harness can verify the workspace and read incidents/events:

```bash
python -m pip install -r harness/requirements.txt
export SENTINEL_ANALYST_TOKEN="<analyst token>"
python harness/run.py --direct \
  --sentinel-url "https://your-sentinel-host" \
  --app-id "<synthetic application id>" \
  --api-key "<one-time application key>"
```

Direct mode refuses applications outside a workspace with `is_synthetic=true`. It posts valid contract payloads with `harness-<runid>-...` identifiers and documentation-range IPs. Use a fresh synthetic application when you want a clean replay. The key is not written to the result files.

`--with-ai` optionally calls the current analyst endpoint, `POST /v1/agent/analyze`, once if a scenario produced an incident. It is outside the default run; the local Compose stack leaves `GROQ_API_KEY` unset.

## Adding a scenario

For local traffic, add an action method and an expected tuple to `LocalRun.run`, using HH routes and request bodies from the HH source. Create accounts, products, and orders through HH endpoints. Poll Sentinel's event read before checking incident presence; do not add fixed sleeps. Use a unique user/IP per scenario unless the contract explicitly requires correlation with an earlier case.

For direct replay, add a `DirectScenario` in `direct_scenarios.py` with the event sequence and expected rules/severity. Use only the event types and metadata keys from the contract. Run both paths where the HH endpoint can produce the scenario.
