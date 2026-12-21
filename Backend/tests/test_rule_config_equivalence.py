"""The Detection Lab adds an optional config to the rules engine. These tests prove that the
default behavior is byte-for-byte the original, and that overrides do what they claim."""
import importlib.util
import random
import sys
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.risk.engine import evaluate_event
from app.risk.rules import DEFAULT_CONFIG, Rule

_spec = importlib.util.spec_from_file_location("reference_engine", Path(__file__).with_name("_reference_engine.py"))
reference = importlib.util.module_from_spec(_spec)
sys.modules["reference_engine"] = reference  # dataclasses need the module registered
_spec.loader.exec_module(reference)  # frozen copy of the engine before the config parameter existed

EVENT_TYPES = [
    "LOGIN_FAILED", "LOGIN_SUCCESS", "LOGIN_SUCCESS", "PROFILE_UPDATE", "ROLE_CHANGE", "DATA_EXPORT",
    "AUTHZ_DENIED", "ORDER_PLACED", "REVIEW_CREATED", "CONTACT_SUBMITTED", "RATE_LIMITED", "ADMIN_ACTION", "REGISTER", "LOGOUT",
]


def _random_stream(rng: random.Random, length: int) -> list[dict]:
    users = ["u1", "u2", "u3", None]
    ips = ["198.51.100.1", "198.51.100.2", "203.0.113.7", None]
    clock = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)
    events = []
    for index in range(length):
        clock += timedelta(seconds=rng.choice([1, 2, 5, 30, 120, 400, 2400]))
        kind = rng.choice(EVENT_TYPES)
        metadata: dict = {}
        if kind == "AUTHZ_DENIED":
            metadata = {"guard": rng.choice(["protect", "admin", "ownership", "bogus"]), "order_id": rng.choice(["o1", "o2", "o3", "o4", None])}
        elif kind == "PROFILE_UPDATE":
            metadata = {"changed_fields": rng.choice([["name"], ["password"], ["email", "name"], "bad", None])}
        elif kind == "DATA_EXPORT":
            metadata = {"record_count": rng.choice([5, 99, 100, 500, "x", None])}
        elif kind == "ORDER_PLACED":
            metadata = {
                "payment_method": rng.choice(["COD", "PayPal"]),
                "first_order": rng.choice([True, False, "yes"]),
                "new_shipping_address": rng.choice([True, False]),
                "items_total_client": rng.choice([100, 6000, 5000.004, "bad"]),
                "items_total_server": rng.choice([100, 6000, 5000, None]),
            }
        events.append({
            "id": f"e{index}", "event_type": kind, "user_identifier": rng.choice(users), "ip_address": rng.choice(ips),
            "created_at": clock, "event_metadata": metadata,
        })
    return events


def _shape(fired):
    return [(r.rule_id, r.points, r.event_ids, r.subject_key) for r in fired]


def test_default_config_matches_the_original_engine_exactly():
    rng = random.Random(20260101)
    compared = 0
    for _ in range(300):
        stream = _random_stream(rng, 40)
        for position, event in enumerate(stream):
            history = stream[:position]
            expected = _shape(reference.evaluate_event(event, history))
            assert _shape(evaluate_event(event, history)) == expected
            assert _shape(evaluate_event(event, history, DEFAULT_CONFIG)) == expected
            compared += 1
    assert compared == 12000


def test_overrides_change_points_and_disabled_rules_contribute_nothing():
    event = {"id": "x", "event_type": "LOGIN_FAILED", "user_identifier": "u1", "ip_address": "198.51.100.1",
             "created_at": datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc), "event_metadata": {}}
    assert {r.rule_id: r.points for r in evaluate_event(event)} == {"S1": 3}
    boosted = replace(DEFAULT_CONFIG, single={**DEFAULT_CONFIG.single, "S1": Rule("S1", 11)})
    assert {r.rule_id: r.points for r in evaluate_event(event, config=boosted)} == {"S1": 11}
    off = replace(DEFAULT_CONFIG, disabled_rules=frozenset({"S1"}))
    assert evaluate_event(event, config=off) == []
    # The shared default is never mutated by a modified copy.
    assert DEFAULT_CONFIG.single["S1"].points == 3
