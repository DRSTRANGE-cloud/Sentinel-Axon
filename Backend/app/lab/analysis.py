from __future__ import annotations

import json
from collections import OrderedDict
from dataclasses import asdict, replace
from typing import Any

from app.lab.catalog import RULE_INFO
from app.lab.scenarios import BY_ID, DEFAULT_BASE_TIME, SCENARIOS, Scenario, build_events
from app.lab.simulator import SimulationResult, simulate
from app.risk.rules import DEFAULT_CONFIG, RULES, RuleConfig

SEVERITY_ORDER = {None: 0, "LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
_IMPACT_CACHE_MAX = 32
_IMPACT_CACHE: OrderedDict[tuple[str, int], list[dict[str, Any]]] = OrderedDict()


def select(scenario_ids: list[str] | None) -> list[Scenario]:
    if not scenario_ids:
        return list(SCENARIOS)
    unknown = [item for item in scenario_ids if item not in BY_ID]
    if unknown:
        raise KeyError(unknown[0])
    return [BY_ID[item] for item in scenario_ids]


def serialize(result: SimulationResult, base) -> dict[str, Any]:
    top = result.top
    return {
        "detected": result.detected,
        "score": top.score if top else 0,
        "severity": top.severity if top else None,
        "rules": sorted(({"rule_id": i["rule_id"], "points": i["points"]} for i in (top.breakdown if top else [])), key=lambda i: i["rule_id"]),
        "timeline": [
            {
                "index": event.index, "event_type": event.event_type, "user": event.user_identifier, "ip": event.ip_address,
                "offset_seconds": int((event.created_at - base).total_seconds()), "risk_points": event.risk_points, "fired": event.fired,
            }
            for event in result.events
        ],
    }


def run_scenario(scenario: Scenario, config: RuleConfig, default_min_score: int) -> dict[str, Any]:
    events = build_events(scenario, DEFAULT_BASE_TIME)
    result = simulate(events, config, default_min_score)
    out = serialize(result, DEFAULT_BASE_TIME)
    fired_anywhere = sorted({item["rule_id"] for event in out["timeline"] for item in event["fired"]})
    out.update({
        "id": scenario.id, "name": scenario.name, "description": scenario.description, "label": scenario.label,
        "known_limitation": scenario.known_limitation, "event_count": len(events),
        "fired_rules": fired_anywhere,
        "matches_shipped_behavior": out["detected"] == scenario.expected_incident and out["severity"] == scenario.expected_severity and set(scenario.required_rules) <= set(fired_anywhere),
    })
    return out


def metrics(runs: list[dict[str, Any]]) -> dict[str, Any]:
    tp = sum(r["label"] == "malicious" and r["detected"] for r in runs)
    fn = sum(r["label"] == "malicious" and not r["detected"] for r in runs)
    fp = sum(r["label"] == "benign" and r["detected"] for r in runs)
    tn = sum(r["label"] == "benign" and not r["detected"] for r in runs)
    return {
        "true_positives": tp, "false_negatives": fn, "false_positives": fp, "true_negatives": tn,
        "precision": round(tp / (tp + fp), 3) if tp + fp else None,
        "recall": round(tp / (tp + fn), 3) if tp + fn else None,
        "scored_scenarios": tp + fn + fp + tn,
        "excluded_observe_only": sum(r["label"] == "observe" for r in runs),
    }


def run_library(config: RuleConfig, default_min_score: int, scenario_ids: list[str] | None = None) -> dict[str, Any]:
    runs = [run_scenario(scenario, config, default_min_score) for scenario in select(scenario_ids)]
    return {"scenarios": runs, "metrics": metrics(runs)}


def compare(baseline: dict[str, Any], modified: dict[str, Any]) -> list[dict[str, Any]]:
    changes = []
    for before, after in zip(baseline["scenarios"], modified["scenarios"]):
        if (before["detected"], before["severity"], before["score"]) != (after["detected"], after["severity"], after["score"]):
            direction = "rescored"  # same detection and severity band, different score
            if SEVERITY_ORDER[after["severity"]] > SEVERITY_ORDER[before["severity"]] or (after["detected"] and not before["detected"]):
                direction = "up"
            elif SEVERITY_ORDER[after["severity"]] < SEVERITY_ORDER[before["severity"]] or (before["detected"] and not after["detected"]):
                direction = "down"
            changes.append({
                "id": before["id"], "name": before["name"], "label": before["label"], "direction": direction,
                "before": {"detected": before["detected"], "severity": before["severity"], "score": before["score"]},
                "after": {"detected": after["detected"], "severity": after["severity"], "score": after["score"]},
            })
    return changes


def _config_cache_key(config: RuleConfig, default_min_score: int) -> tuple[str, int]:
    raw = asdict(config)
    raw["disabled_rules"] = sorted(config.disabled_rules)
    return (json.dumps(raw, sort_keys=True, default=str, separators=(",", ":")), default_min_score)


def rule_impact(config: RuleConfig, default_min_score: int) -> list[dict[str, Any]]:
    """Evaluate the impact of disabling each rule individually against ``config``."""
    key = _config_cache_key(config, default_min_score)
    cached = _IMPACT_CACHE.get(key)
    if cached is not None:
        _IMPACT_CACHE.move_to_end(key)
        return cached

    baseline = run_library(config, default_min_score)
    scenarios = baseline["scenarios"]
    rows: list[dict[str, Any]] = []

    for rule_id in RULES:
        name = RULE_INFO.get(rule_id, (rule_id, ""))[0]
        scenarios_fired = sum(1 for scenario in scenarios if rule_id in scenario["fired_rules"])
        fires_in_library = scenarios_fired > 0
        events_affected = sum(
            1
            for scenario in scenarios
            for event in scenario["timeline"]
            for fired in event["fired"]
            if fired["rule_id"] == rule_id
        )
        points_contributed = sum(
            item["points"]
            for scenario in scenarios
            for item in scenario["rules"]
            if item["rule_id"] == rule_id
        )

        if rule_id in config.disabled_rules:
            rows.append({
                "rule_id": rule_id,
                "name": name,
                "already_disabled": True,
                "fires_in_library": False,
                "scenarios_fired": 0,
                "events_affected": 0,
                "points_contributed": 0,
                "scenarios_changed": 0,
                "malicious_missed": [],
                "severity_lowered": [],
                "false_positives_removed": [],
                "changes_outcome": False,
                "role": "no effect in this library",
            })
            continue

        off = replace(config, disabled_rules=config.disabled_rules | frozenset({rule_id}))
        modified = run_library(off, default_min_score)
        changes = compare(baseline, modified)
        malicious_missed = [
            c["name"] for c in changes
            if c["label"] == "malicious" and c["before"]["detected"] and not c["after"]["detected"]
        ]
        severity_lowered = [
            c["name"] for c in changes
            if c["direction"] == "down" and c["after"]["detected"]
        ]
        false_positives_removed = [
            c["name"] for c in changes
            if c["label"] == "benign" and c["before"]["detected"] and not c["after"]["detected"]
        ]
        role = (
            "critical"
            if malicious_missed
            else ("tunes severity" if changes else "no effect in this library")
        )
        rows.append({
            "rule_id": rule_id,
            "name": name,
            "already_disabled": False,
            "fires_in_library": fires_in_library,
            "scenarios_fired": scenarios_fired,
            "events_affected": events_affected,
            "points_contributed": points_contributed,
            "scenarios_changed": len(changes),
            "malicious_missed": malicious_missed,
            "severity_lowered": severity_lowered,
            "false_positives_removed": false_positives_removed,
            "changes_outcome": bool(malicious_missed or false_positives_removed),
            "role": role,
        })

    _IMPACT_CACHE[key] = rows
    while len(_IMPACT_CACHE) > _IMPACT_CACHE_MAX:
        _IMPACT_CACHE.popitem(last=False)
    return rows


def ablation(default_min_score: int) -> list[dict[str, Any]]:
    """Backward-compatible default-config ablation returning the original row keys."""
    legacy_keys = ("rule_id", "scenarios_changed", "malicious_missed", "severity_lowered", "false_positives_removed", "role")
    return [{k: row[k] for k in legacy_keys} for row in rule_impact(DEFAULT_CONFIG, default_min_score)]
