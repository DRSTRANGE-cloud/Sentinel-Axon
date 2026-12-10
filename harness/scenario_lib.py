from __future__ import annotations

import json
import os
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlparse

import httpx


HONESTY = "The results measure Sentinel against scenarios we wrote, not real-world detection accuracy."
DOC_IPS = ("203.0.113.0/24", "198.51.100.0/24")
COMPOSE_HH_HOSTS = {"hh-backend"}
LOCAL_HH_HOSTS = {"localhost", "127.0.0.1"}
POLL_TIMEOUT_SECONDS = 5.0


class HarnessError(RuntimeError):
    pass


@dataclass
class ScenarioResult:
    name: str
    status: str
    expected_rules: list[str]
    fired_rules: list[str]
    expected_severity: str | None
    severity: str | None
    incident_id: str | None
    application_ok: bool
    linked_events_ok: bool
    milliseconds_to_incident: float | None
    error: str | None = None


def assert_local_hh_url(value: str) -> None:
    host = (urlparse(value).hostname or "").lower()
    if host not in LOCAL_HH_HOSTS | COMPOSE_HH_HOSTS:
        raise HarnessError("Refusing scenarios: HH_BASE_URL must use localhost, 127.0.0.1, or the compose service hh-backend.")


def require_docs_range(ip: str) -> None:
    import ipaddress

    parsed = ipaddress.ip_address(ip)
    if not any(parsed in ipaddress.ip_network(cidr) for cidr in DOC_IPS):
        raise HarnessError("Scenario source IPs must come from 203.0.113.0/24 or 198.51.100.0/24.")


class SentinelClient:
    def __init__(self, base_url: str, analyst_token: str, timeout: float = 5.0):
        self.base_url = base_url.rstrip("/")
        self.analyst_headers = {"Authorization": f"Bearer {analyst_token}"}
        self.http = httpx.Client(base_url=self.base_url, timeout=timeout)

    def close(self) -> None:
        self.http.close()

    def request(self, method: str, path: str, **kwargs) -> httpx.Response:
        response = self.http.request(method, path, **kwargs)
        if response.status_code >= 500:
            raise HarnessError(f"Sentinel returned HTTP {response.status_code} for {method} {path}.")
        return response

    def list_incidents(self, application_id: str) -> list[dict[str, Any]]:
        response = self.request(
            "GET", "/v1/incidents", headers=self.analyst_headers,
            params={"application_id": application_id},
        )
        if response.status_code != 200:
            raise HarnessError(f"Analyst incident read returned HTTP {response.status_code}.")
        return response.json().get("incidents", [])

    def incident_detail(self, incident_id: str) -> dict[str, Any]:
        response = self.request("GET", f"/v1/incidents/{incident_id}", headers=self.analyst_headers)
        if response.status_code != 200:
            raise HarnessError(f"Incident detail returned HTTP {response.status_code}.")
        return response.json()

    def events(self, application_id: str, **filters: Any) -> dict[str, Any]:
        response = self.request(
            "GET", "/v1/events", headers=self.analyst_headers,
            params={"application_id": application_id, "limit": 200, **filters},
        )
        if response.status_code != 200:
            raise HarnessError(f"Analyst event read returned HTTP {response.status_code}.")
        return response.json()

    def wait_for_event_count(self, application_id: str, expected: int, **filters: Any) -> dict[str, Any]:
        deadline = time.monotonic() + POLL_TIMEOUT_SECONDS
        delay = 0.05
        last = {"events": [], "total": 0}
        while time.monotonic() < deadline:
            last = self.events(application_id, **filters)
            if last.get("total", 0) >= expected:
                return last
            time.sleep(delay)
            delay = min(delay * 1.5, 0.3)
        raise HarnessError(f"Timed out waiting for {expected} matching Sentinel events; observed {last.get('total', 0)}.")

    def wait_for_incident(self, application_id: str, before_ids: set[str], subject: str | None = None, last_request_at: float | None = None) -> tuple[dict[str, Any] | None, float | None]:
        start = time.monotonic()
        deadline = start + POLL_TIMEOUT_SECONDS
        delay = 0.05
        while time.monotonic() < deadline:
            incidents = self.list_incidents(application_id)
            if subject:
                candidates = [item for item in incidents if item.get("subject") == subject]
            else:
                candidates = [item for item in incidents if str(item.get("id")) not in before_ids]
            if candidates:
                item = candidates[0]
                timer_start = last_request_at if last_request_at is not None else start
                return self.incident_detail(str(item["id"])), (time.monotonic() - timer_start) * 1000
            time.sleep(delay)
            delay = min(delay * 1.5, 0.3)
        return None, None


def rule_ids(incident: dict[str, Any] | None) -> list[str]:
    return sorted({
        str(item.get("rule_id"))
        for item in (incident or {}).get("risk_breakdown", [])
        if isinstance(item, dict) and item.get("rule_id")
    })


def check_incident(
    *,
    name: str,
    expected_rules: list[str],
    expected_severity: str | None,
    incident: dict[str, Any] | None,
    application_id: str,
    elapsed_ms: float | None,
    no_incident: bool = False,
    no_incident_fired_rules: list[str] | None = None,
) -> ScenarioResult:
    fired = rule_ids(incident) if incident else sorted(no_incident_fired_rules or [])
    if no_incident:
        passed = incident is None and set(expected_rules).issubset(fired)
        got_severity = incident.get("severity") if incident else None
        incident_id = str(incident.get("id")) if incident else None
        app_ok = incident is None or incident.get("application_id") == application_id
        linked = (incident or {}).get("linked_events", [])
        linked_ok = incident is None or bool(linked and all(event.get("application_id") == application_id for event in linked))
    else:
        passed = incident is not None
        got_severity = incident.get("severity") if incident else None
        incident_id = str(incident.get("id")) if incident else None
        app_ok = bool(incident and incident.get("application_id") == application_id)
        linked = (incident or {}).get("linked_events", [])
        linked_ok = bool(incident is not None and linked) and all(event.get("application_id") == application_id for event in linked)
        passed = passed and set(expected_rules).issubset(fired) and got_severity == expected_severity and app_ok and linked_ok
    return ScenarioResult(
        name=name,
        status="pass" if passed else "fail",
        expected_rules=sorted(expected_rules),
        fired_rules=fired,
        expected_severity=expected_severity,
        severity=got_severity,
        incident_id=incident_id,
        application_ok=app_ok,
        linked_events_ok=linked_ok,
        milliseconds_to_incident=round(elapsed_ms, 2) if elapsed_ms is not None else None,
        error=None if passed else "scenario assertions did not match the contract",
    )


def write_results(
    *, mode: str, results: list[ScenarioResult], baseline_events: int,
    false_positive_incidents: int, run_id: str, reason: str | None = None,
    extra: dict[str, Any] | None = None,
) -> tuple[Path, Path]:
    output_dir = Path(os.environ.get("RESULTS_DIR", Path(__file__).parent / "results"))
    output_dir.mkdir(parents=True, exist_ok=True)
    attacks = [result for result in results if result.name != "baseline"]
    detected = sum(result.status == "pass" and result.expected_severity is not None for result in attacks)
    payload = {
        "status": "not_run" if reason else ("pass" if all(result.status == "pass" for result in results) else "fail"),
        "mode": mode,
        "run_id": run_id,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "scenarios_detected": detected,
        "scenarios_total": len(attacks),
        "baseline_events_sent": baseline_events,
        "false_positive_incidents": false_positive_incidents,
        "false_positive_target": 0,
        "honesty": HONESTY,
        "reason": reason,
        "scenarios": [asdict(result) for result in results],
        **(extra or {}),
    }
    json_path = output_dir / "latest.json"
    markdown_path = output_dir / "latest.md"
    json_path.write_text(json.dumps(payload, indent=2, sort_keys=True), encoding="utf-8")
    lines = [
        "# Sentinel scenario results",
        "",
        f"Status: **{payload['status']}**  ",
        f"Mode: `{mode}`  ",
        f"Scenarios detected: **{detected}/{len(attacks)}**  ",
        f"Baseline events: **{baseline_events}**  ",
        f"False-positive baseline incidents: **{false_positive_incidents}** (target: 0)",
        "",
        HONESTY,
        "",
        "| Scenario | Result | Rules expected | Rules fired | Severity expected/got | Time to incident (ms) |",
        "|---|---:|---|---|---|---:|",
    ]
    for result in results:
        expected_severity = result.expected_severity or "none"
        actual_severity = result.severity or "none"
        time_value = "—" if result.milliseconds_to_incident is None else f"{result.milliseconds_to_incident:.2f}"
        lines.append(
            f"| {result.name} | {result.status} | {', '.join(result.expected_rules) or '—'} | "
            f"{', '.join(result.fired_rules) or '—'} | {expected_severity} / {actual_severity} | {time_value} |"
        )
    if reason:
        lines.extend(["", f"Run reason: {reason}"])
    lines.extend(["", "Linked-event and application isolation assertions are recorded in `latest.json`.", ""])
    markdown_path.write_text("\n".join(lines), encoding="utf-8")
    return json_path, markdown_path


def capture_case(
    *, name: str,
    expected_rules: list[str],
    expected_severity: str | None,
    application_id: str,
    before_ids: set[str],
    sentinel: SentinelClient,
    subject: str | None,
    last_request_at: float | None = None,
    no_incident: bool = False,
    no_incident_fired_rules: list[str] | None = None,
) -> ScenarioResult:
    if no_incident:
        # Callers wait for matching event delivery before this absence check.
        incident = None
        elapsed = None
        after_ids = {str(item.get("id")) for item in sentinel.list_incidents(application_id)}
        if after_ids - before_ids:
            incident = next((sentinel.incident_detail(value) for value in after_ids - before_ids), None)
    else:
        incident, elapsed = sentinel.wait_for_incident(application_id, before_ids, subject, last_request_at)
    return check_incident(
        name=name, expected_rules=expected_rules, expected_severity=expected_severity,
        incident=incident, application_id=application_id, elapsed_ms=elapsed,
        no_incident=no_incident, no_incident_fired_rules=no_incident_fired_rules,
    )


def user_agent() -> str:
    return "Sentinel scenario harness"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
