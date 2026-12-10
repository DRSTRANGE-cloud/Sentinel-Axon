from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

import httpx
from bson import ObjectId
from pymongo import MongoClient

from direct_scenarios import make_scenarios
from scenario_lib import (
    HarnessError,
    SentinelClient,
    assert_local_hh_url,
    capture_case,
    check_incident,
    require_docs_range,
    rule_ids,
    write_results,
)


RESULTS_DIR = Path(os.environ.get("RESULTS_DIR", Path(__file__).parent / "results"))
STATE_PATH = RESULTS_DIR / ".run-state.json"
RUN_ID = uuid4().hex[:12]


def _response(response: httpx.Response, expected: set[int], description: str) -> dict:
    if response.status_code not in expected:
        raise HarnessError(f"{description} returned HTTP {response.status_code}; expected {sorted(expected)}.")
    try:
        return response.json()
    except ValueError:
        return {}


def _register(hh: httpx.Client, label: str, ip: str, run_id: str) -> dict:
    email = f"harness-{run_id}-{label}@example.test"
    password = f"Harness-{run_id}-{label}-only!"
    body = {"name": f"Harness {label}", "email": email, "password": password}
    result = _response(
        hh.post("/api/users", json=body, headers={"X-Forwarded-For": ip}),
        {201}, f"register {label}",
    )
    if not result.get("_id") or not result.get("token"):
        raise HarnessError(f"Registration for {label} returned an incomplete response.")
    return {
        "id": str(result["_id"]), "email": email, "password": password,
        "name": body["name"], "token": result["token"],
    }


def _login(hh: httpx.Client, account: dict, ip: str) -> str:
    result = _response(
        hh.post("/api/users/login", json={"email": account["email"], "password": account["password"]},
                headers={"X-Forwarded-For": ip}),
        {200}, f"login {account['name']}",
    )
    account["token"] = result["token"]
    return account["token"]


def _promote_with_admin(hh: httpx.Client, admin: dict, target: dict, *, is_admin: bool, is_seller: bool) -> None:
    response = hh.put(
        f"/api/users/{target['id']}",
        json={"name": target["name"], "email": target["email"], "isAdmin": is_admin, "isAdminSeller": is_seller},
        headers={"Authorization": f"Bearer {admin['token']}", "X-Forwarded-For": "198.51.100.100"},
    )
    _response(response, {200}, f"configure local role for {target['name']}")


def _prepare() -> int:
    base_url = os.environ.get("HH_BASE_URL", "")
    assert_local_hh_url(base_url)
    if os.environ.get("SENTINEL_ENABLED", "false").lower() == "true":
        raise HarnessError("Role fixtures must be prepared with Sentinel telemetry disabled; run.sh enables it before scenarios.")
    mongo_uri = os.environ.get("MONGO_URI", "")
    mongo_host = (urlparse(mongo_uri).hostname or "").lower()
    if mongo_host not in {"mongo", "localhost", "127.0.0.1"}:
        raise HarnessError("Refusing to alter fixture roles: MONGO_URI must use the local compose mongo service.")
    app_id = os.environ.get("SENTINEL_APP_ID", "")
    app_key = os.environ.get("SENTINEL_API_KEY", "")
    analyst_token = os.environ.get("SENTINEL_ANALYST_TOKEN", "")
    admin_token = os.environ.get("SENTINEL_ADMIN_TOKEN", "")
    if not all((app_id, app_key, analyst_token, admin_token)):
        raise HarnessError("The local stack is missing its test-only Sentinel credentials.")

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    run_id = uuid4().hex[:12]
    accounts: dict[str, dict] = {}
    with httpx.Client(base_url=base_url.rstrip("/"), timeout=10) as hh:
        ready_deadline = time.monotonic() + 30
        ready = False
        while time.monotonic() < ready_deadline:
            try:
                response = hh.get("/api/products", timeout=2)
                if response.status_code == 200 and isinstance(response.json().get("products"), list):
                    ready = True
                    break
            except (httpx.HTTPError, ValueError):
                pass
            time.sleep(0.2)
        if not ready:
            raise HarnessError("Handmade Haven did not become ready for a Mongo-backed API request.")
        for index, label in enumerate(("admin", "seller1", "seller2", "single_export_admin"), start=100):
            ip = f"198.51.100.{index}"
            require_docs_range(ip)
            accounts[label] = _register(hh, label, ip, run_id)

        # HH has no public bootstrap-admin route. Create every user through HTTP,
        # then promote only this local fixture account directly in disposable Mongo.
        with MongoClient(mongo_uri, serverSelectionTimeoutMS=5000) as mongo:
            database = mongo.get_default_database()
            if database is None:
                raise HarnessError("MONGO_URI must name the disposable Handmade Haven database.")
            update = database["users"].update_one(
                {"_id": ObjectId(accounts["admin"]["id"])},
                {"$set": {"isAdmin": True, "isAdminSeller": False}},
            )
            if update.matched_count != 1:
                raise HarnessError("Could not promote the local bootstrap admin in the disposable database.")

        _login(hh, accounts["admin"], "198.51.100.110")
        _promote_with_admin(hh, accounts["admin"], accounts["seller1"], is_admin=False, is_seller=True)
        _promote_with_admin(hh, accounts["admin"], accounts["seller2"], is_admin=False, is_seller=True)
        _promote_with_admin(hh, accounts["admin"], accounts["single_export_admin"], is_admin=True, is_seller=False)

    sentinel = SentinelClient(os.environ["SENTINEL_URL"], analyst_token)
    try:
        app_response = _response(
            sentinel.request("GET", f"/v1/applications/{app_id}", headers=sentinel.analyst_headers),
            {200}, "read seeded application",
        )
        workspace_id = app_response.get("workspace_id")
        workspaces = _response(
            sentinel.request("GET", "/v1/workspaces", headers=sentinel.analyst_headers,
                             params={"workspace_id": workspace_id}),
            {200}, "verify local synthetic workspace",
        )
        if not workspaces or not workspaces[0].get("is_synthetic"):
            raise HarnessError("The local Sentinel seed workspace is not marked synthetic.")
        if sentinel.events(app_id).get("total") != 0 or sentinel.list_incidents(app_id):
            raise HarnessError("The newly seeded local application was not empty before HH scenarios.")
        app_b = _response(
            sentinel.request("POST", "/v1/applications", headers={"X-Admin-Token": admin_token}, json={
                "workspace_id": workspace_id, "name": f"Harness isolation {run_id}", "environment": "test",
            }),
            {200}, "create second local application",
        )
    finally:
        sentinel.close()

    STATE_PATH.write_text(json.dumps({
        "run_id": run_id,
        "users": accounts,
        "application_b_id": app_b["id"],
        "application_b_key": app_b["api_key"],
    }), encoding="utf-8")
    STATE_PATH.chmod(0o600)
    print("Prepared local HH users and second application; telemetry is still disabled until run.sh restarts HH.")
    return 0


def _synthetic_workspace(sentinel: SentinelClient, app_id: str) -> None:
    response = _response(
        sentinel.request("GET", f"/v1/applications/{app_id}", headers=sentinel.analyst_headers),
        {200}, "read target application",
    )
    workspace_id = response.get("workspace_id")
    workspaces = _response(
        sentinel.request("GET", "/v1/workspaces", headers=sentinel.analyst_headers, params={"workspace_id": workspace_id}),
        {200}, "read target workspace",
    )
    if not workspaces or workspaces[0].get("is_synthetic") is not True:
        raise HarnessError("Direct mode requires the target application to belong to an is_synthetic=true workspace.")


def _direct(args: argparse.Namespace) -> int:
    if not args.sentinel_url or not args.app_id or not args.api_key:
        raise HarnessError("Direct mode needs --sentinel-url, --app-id, and --api-key.")
    analyst_token = os.environ.get("SENTINEL_ANALYST_TOKEN") or os.environ.get("ANALYST_API_TOKEN")
    if not analyst_token:
        raise HarnessError("Set SENTINEL_ANALYST_TOKEN (or ANALYST_API_TOKEN) to verify the target synthetic workspace and read results.")
    sentinel = SentinelClient(args.sentinel_url, analyst_token)
    results = []
    sent = 0
    run_id = uuid4().hex[:12]
    before_baseline = sentinel.list_incidents(args.app_id)
    baseline_ids = {str(item.get("id")) for item in before_baseline}
    try:
        _synthetic_workspace(sentinel, args.app_id)
        for scenario in make_scenarios(args.app_id, run_id):
            require_docs_range(scenario.ip)
            before = sentinel.list_incidents(args.app_id)
            before_ids = {str(item.get("id")) for item in before}
            last_request_at = None
            single_rule_ids = []
            for event in scenario.events:
                if event["ip_address"] != scenario.ip and scenario.name not in {"account takeover and password change", "takeover, role change, user export"}:
                    raise HarnessError(f"Scenario {scenario.name} contains an unexpected source IP.")
                response = sentinel.request(
                    "POST", "/v1/events", headers={"Authorization": f"Bearer {args.api_key}"}, json=event,
                )
                result = _response(response, {201}, f"ingest {scenario.name}")
                sent += 1
                last_request_at = time.monotonic()
                if result.get("risk_points") == 15 and event["event_type"] == "AUTHZ_DENIED":
                    single_rule_ids.append("S4")
                if result.get("risk_points") in (10, 25) and event["event_type"] == "DATA_EXPORT":
                    single_rule_ids.append("S8")
                if result.get("risk_points") == 40 and event["event_type"] == "ORDER_PLACED":
                    single_rule_ids.append("S9")
            sentinel.wait_for_event_count(args.app_id, scenario.expected_event_count, ip_address=scenario.ip)
            if scenario.expected_severity is None:
                result = capture_case(
                    name=scenario.name, expected_rules=scenario.expected_rules, expected_severity=None,
                    application_id=args.app_id, before_ids=before_ids, sentinel=sentinel,
                    subject=scenario.subject, last_request_at=last_request_at,
                    no_incident=True, no_incident_fired_rules=single_rule_ids,
                )
            else:
                incident, elapsed = sentinel.wait_for_incident(
                    args.app_id, before_ids, scenario.subject, last_request_at,
                )
                result = check_incident(
                    name=scenario.name, expected_rules=scenario.expected_rules,
                    expected_severity=scenario.expected_severity, incident=incident,
                    application_id=args.app_id, elapsed_ms=elapsed,
                )
            results.append(result)

        ai_result = None
        if args.with_ai:
            candidate = next((result for result in results if result.incident_id), None)
            if candidate:
                try:
                    response = sentinel.request(
                        "POST", "/v1/agent/analyze", headers=sentinel.analyst_headers,
                        params={"application_id": args.app_id},
                    )
                    ai_result = {"attempted": True, "endpoint": "/v1/agent/analyze", "http_status": response.status_code}
                except HarnessError as error:
                    ai_result = {"attempted": True, "endpoint": "/v1/agent/analyze", "error": str(error)}
            else:
                ai_result = {"attempted": False, "reason": "no scenario produced an incident"}
        write_results(
            mode="direct", results=results, baseline_events=0, false_positive_incidents=0,
            run_id=run_id, extra={"events_sent": sent, "ai": ai_result, "preexisting_incidents": len(baseline_ids)},
        )
    finally:
        sentinel.close()
    passed = all(result.status == "pass" for result in results)
    print(f"Direct mode: {sum(result.status == 'pass' for result in results)}/{len(results)} scenarios passed; {sent} events sent.")
    print("Results: results/latest.json and results/latest.md")
    return 0 if passed else 1


def _local(args: argparse.Namespace) -> int:
    assert_local_hh_url(os.environ.get("HH_BASE_URL", ""))
    os.environ["HARNESS_WITH_AI"] = "true" if args.with_ai else "false"
    import pytest

    return int(pytest.main(["-q", "-s", "test_local.py"]))


def main() -> int:
    parser = argparse.ArgumentParser(description="Sentinel scenario harness")
    parser.add_argument("--prepare", action="store_true", help="Prepare local synthetic roles and a second app while HH telemetry is disabled.")
    parser.add_argument("--local", action="store_true", help="Run real Handmade Haven HTTP scenarios with pytest.")
    parser.add_argument("--direct", action="store_true", help="Replay contract payloads directly into a verified synthetic Sentinel app.")
    parser.add_argument("--sentinel-url")
    parser.add_argument("--app-id")
    parser.add_argument("--api-key")
    parser.add_argument("--with-ai", action="store_true", help="Optionally call the current analyst AI analysis endpoint once.")
    args = parser.parse_args()
    try:
        modes = sum((args.prepare, args.local, args.direct))
        if modes != 1:
            raise HarnessError("Choose exactly one of --prepare, --local, or --direct.")
        if args.prepare:
            return _prepare()
        if args.local:
            return _local(args)
        return _direct(args)
    except Exception as error:
        message = str(error).splitlines()[0]
        if args.direct:
            write_results(mode="direct", results=[], baseline_events=0, false_positive_incidents=0,
                          run_id=RUN_ID, reason=message)
        print(f"Harness stopped: {message}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
