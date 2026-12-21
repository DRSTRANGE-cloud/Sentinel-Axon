"""Detection Lab: pure behavior and API contract. No database needed."""
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.lab.analysis import ablation, run_library
from app.lab.catalog import LabOverrides, build_config
from app.main import app
from app.risk.rules import DEFAULT_CONFIG


def _run(overrides=None):
    config = build_config(LabOverrides(**overrides)) if overrides else DEFAULT_CONFIG
    return run_library(config, 40)


def _by_id(result):
    return {scenario["id"]: scenario for scenario in result["scenarios"]}


def test_every_scenario_matches_the_behavior_the_shipped_rules_declare():
    result = _run()
    assert len(result["scenarios"]) == 15
    assert [s["id"] for s in result["scenarios"] if not s["matches_shipped_behavior"]] == []


def test_baseline_metrics_are_pinned_and_honest_about_known_limitations():
    metrics = _run()["metrics"]
    assert (metrics["true_positives"], metrics["false_negatives"], metrics["false_positives"], metrics["true_negatives"]) == (7, 1, 1, 3)
    assert metrics["precision"] == 0.875 and metrics["recall"] == 0.875
    assert metrics["excluded_observe_only"] == 3


def test_widening_w1_catches_the_slow_brute_force():
    before = _by_id(_run())["slow_brute_force"]
    after = _by_id(_run({"rules": {"W1": {"points": 40, "window_minutes": 30}}}))["slow_brute_force"]
    assert before["detected"] is False
    assert after["detected"] is True and after["severity"] == "MEDIUM"


def test_raising_w2_threshold_removes_the_false_positive_but_keeps_real_stuffing_detected():
    tuned = _by_id(_run({"rules": {"W2": {"threshold": 8}}}))
    assert tuned["shared_office_ip"]["detected"] is False
    assert tuned["credential_stuffing"]["detected"] is True


def test_ablation_marks_w1_critical_and_names_what_it_removes():
    rows = {row["rule_id"]: row for row in ablation(40)}
    assert rows["W1"]["role"] == "critical"
    assert "Brute force" in rows["W1"]["malicious_missed"]
    assert "Shared office network" in rows["W1"]["false_positives_removed"]


def test_overrides_reject_unknown_and_inconsistent_input():
    for bad in (
        {"rules": {"W99": {"points": 5}}},
        {"rules": {"S1": {"window_minutes": 5}}},
        {"rules": {"W4": {"threshold": 3}}},
        {"rules": {"W1": {"points": 101}}},
        {"disabled_rules": ["nope"]},
        {"surprise": 1},
    ):
        with pytest.raises(ValidationError):
            LabOverrides(**bad)


def test_building_a_config_never_mutates_the_shared_defaults():
    config = build_config(LabOverrides(rules={"W1": {"points": 1}}, disabled_rules=["S1"], incident_min_score=90))
    assert config.window["W1"].points == 1 and config.disabled_rules == frozenset({"S1"}) and config.incident_min_score == 90
    assert DEFAULT_CONFIG.window["W1"].points == 25 and DEFAULT_CONFIG.disabled_rules == frozenset()
    assert DEFAULT_CONFIG.incident_min_score is None


@pytest.fixture
def client():
    app.dependency_overrides[get_settings] = lambda: Settings(database_url="sqlite:///unused", admin_api_token="admin-secret", analyst_api_token="analyst-secret")
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_settings, None)


ANALYST = {"Authorization": "Bearer analyst-secret"}


def test_lab_requires_the_analyst_token(client):
    assert client.get("/v1/lab/catalog").status_code == 401
    assert client.post("/v1/lab/simulate", json={}).status_code == 401
    assert client.get("/v1/lab/ablation").status_code == 401
    assert client.get("/v1/lab/catalog", headers={"Authorization": "Bearer admin-secret"}).status_code == 401


def test_catalog_lists_rules_parameters_and_scenarios(client):
    body = client.get("/v1/lab/catalog", headers=ANALYST).json()
    assert len(body["rules"]) == 19 and len(body["scenarios"]) == 15
    w1 = next(rule for rule in body["rules"] if rule["rule_id"] == "W1")
    assert (w1["points"], w1["window_minutes"], w1["threshold"]) == (25, 5, 5)
    assert {p["name"] for p in body["parameters"]} >= {"incident_min_score", "cod_high_value_threshold"}


def test_simulate_returns_baseline_alone_or_with_changes(client):
    plain = client.post("/v1/lab/simulate", json={}, headers=ANALYST).json()
    assert plain["modified"] is None and plain["changes"] == []
    tuned = client.post("/v1/lab/simulate", json={"overrides": {"rules": {"W1": {"points": 40, "window_minutes": 30}}}}, headers=ANALYST).json()
    names = {change["name"]: change for change in tuned["changes"]}
    assert names["Slow brute force"]["direction"] == "up"
    assert tuned["modified"]["metrics"]["recall"] > tuned["baseline"]["metrics"]["recall"]


def test_simulate_rejects_bad_input_with_422(client):
    assert client.post("/v1/lab/simulate", json={"scenario_ids": ["nope"]}, headers=ANALYST).status_code == 422
    assert client.post("/v1/lab/simulate", json={"overrides": {"rules": {"W99": {"points": 1}}}}, headers=ANALYST).status_code == 422
    assert client.post("/v1/lab/simulate", json={"overrides": {"hack": 1}}, headers=ANALYST).status_code == 422
