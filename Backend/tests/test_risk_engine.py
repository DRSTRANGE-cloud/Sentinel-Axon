from datetime import datetime, timedelta, timezone

import pytest

from app.risk.engine import evaluate_event

BASE = datetime(2026, 1, 1, tzinfo=timezone.utc)


def event(kind, second=0, user="user-1", ip="192.0.2.1", metadata=None, event_id=None):
    return {"id": event_id or f"{kind}-{second}-{user}", "application_id": "app-a", "event_type": kind,
            "user_identifier": user, "ip_address": ip, "event_metadata": metadata or {},
            "created_at": BASE + timedelta(seconds=second)}


def fired(current, history=()):
    return {rule.rule_id: rule.points for rule in evaluate_event(current, history)}


@pytest.mark.parametrize("kind,expected", [
    ("LOGIN_FAILED", {"S1": 3}), ("REGISTER", {}), ("PAYMENT_SUCCESS", {}),
    ("ORDER_DELIVERED", {}), ("REVIEW_CREATED", {}), ("CONTACT_SUBMITTED", {}),
])
def test_single_events_and_zero_point_events(kind, expected):
    assert fired(event(kind)) == expected


@pytest.mark.parametrize("count,points", [(4, None), (5, 25), (15, 40)])
def test_w1_threshold_and_escalation(count, points):
    history = [event("LOGIN_FAILED", second=i) for i in range(count - 1)]
    assert fired(event("LOGIN_FAILED", second=count - 1), history).get("W1") == points


def test_w2_distinct_users_and_negative():
    history = [event("LOGIN_FAILED", second=i, user=f"u{i}") for i in range(4)]
    assert fired(event("LOGIN_FAILED", second=4, user="u4"), history)["W2"] == 35
    repeats = [event("LOGIN_FAILED", second=i, user="same") for i in range(4)]
    assert "W2" not in fired(event("LOGIN_FAILED", second=4, user="same"), repeats)


def test_w3_w4_anomalous_and_new_ip_login():
    failures = [event("LOGIN_FAILED", second=i) for i in range(5)]
    assert fired(event("LOGIN_SUCCESS", second=6, ip="192.0.2.2"), failures) == {"W3": 30, "W4": 10}
    assert fired(event("LOGIN_SUCCESS", second=7), failures) == {"W3": 30}


def test_s3_s4_s5_s6_s7_s8_s9_positive_and_negative():
    assert fired(event("AUTHZ_DENIED", metadata={"guard": "admin"})) == {"S3": 8}
    assert fired(event("AUTHZ_DENIED", metadata={"guard": "ownership"})) == {"S4": 15}
    assert fired(event("PROFILE_UPDATE", metadata={"changed_fields": ["name"]})) == {}
    assert fired(event("PROFILE_UPDATE", metadata={"changed_fields": ["email"]})) == {"S5": 10}
    assert fired(event("ROLE_CHANGE")) == {"S6": 40}
    assert fired(event("ADMIN_ACTION")) == {"S7": 15}
    assert fired(event("DATA_EXPORT", metadata={"record_count": 1})) == {"S8": 10}
    assert fired(event("DATA_EXPORT", metadata={"record_count": 100})) == {"S8": 25}
    assert fired(event("ORDER_PLACED", metadata={"items_total_client": 10, "items_total_server": 10.005})) == {}
    assert fired(event("ORDER_PLACED", metadata={"items_total_client": 10, "items_total_server": 10.02})) == {"S9": 40}


@pytest.mark.parametrize("kind,metadata,expected", [
    ("LOGIN_FAILED", {}, {"S1": 3}),
    ("RATE_LIMITED", {}, {}),  # S2 is explicitly deferred.
    ("AUTHZ_DENIED", {"guard": "admin"}, {"S3": 8}),
    ("AUTHZ_DENIED", {"guard": "ownership"}, {"S4": 15}),
    ("PROFILE_UPDATE", {"changed_fields": ["password"]}, {"S5": 10}),
    ("ROLE_CHANGE", {}, {"S6": 40}),
    ("ADMIN_ACTION", {}, {"S7": 15}),
    ("DATA_EXPORT", {"record_count": 99}, {"S8": 10}),
    ("DATA_EXPORT", {"record_count": 100}, {"S8": 25}),
    ("ORDER_PLACED", {"items_total_client": 5, "items_total_server": 5.01}, {}),
    ("ORDER_PLACED", {"items_total_client": 5, "items_total_server": 5.02}, {"S9": 40}),
])
def test_each_single_rule_contract_case(kind, metadata, expected):
    assert fired(event(kind, metadata=metadata)) == expected


def test_w5_w6_w7_follow_anomalous_login():
    history = [event("LOGIN_FAILED", second=i) for i in range(5)]
    history.append(event("LOGIN_SUCCESS", second=6, ip="192.0.2.2"))
    profile = event("PROFILE_UPDATE", second=10, ip="192.0.2.2", metadata={"changed_fields": ["password"]})
    assert fired(profile, history) == {"S5": 10, "W5": 25}
    role = event("ROLE_CHANGE", second=11, ip="192.0.2.2")
    assert fired(role, history) == {"S6": 40, "W6": 20}
    export = event("DATA_EXPORT", second=12, ip="192.0.2.2", metadata={"resource": "users", "record_count": 1})
    assert fired(export, [*history, role]) == {"S8": 10, "W7": 25}


def test_w9_ownership_order_escalation_and_negative():
    prior = [event("AUTHZ_DENIED", second=i, metadata={"guard": "ownership", "order_id": f"o{i}"}) for i in range(2)]
    current = event("AUTHZ_DENIED", second=2, metadata={"guard": "ownership", "order_id": "o2"})
    assert fired(current, prior) == {"S4": 15, "W9": 35}
    assert "W9" not in fired(event("AUTHZ_DENIED", second=2, user="other", ip="198.51.100.2", metadata={"guard": "admin"}), prior)


@pytest.mark.parametrize("case,expected", [
    ("w1_below", {}), ("w1_at_threshold", {"W1": 25}),
    ("w2_below", {}), ("w2_at_threshold", {"W2": 35}),
    ("w3_below", {}), ("w3_at_threshold", {"W3": 30}),
    ("w4_without_history", {}), ("w4_new_ip", {"W4": 10}),
])
def test_login_window_rule_thresholds(case, expected):
    if case.startswith("w1"):
        history = [event("LOGIN_FAILED", second=i) for i in range(3 if case.endswith("below") else 4)]
        result = fired(event("LOGIN_FAILED", second=5), history)
        result = {key: value for key, value in result.items() if key.startswith("W")}
    elif case.startswith("w2"):
        n = 3 if case.endswith("below") else 4
        history = [event("LOGIN_FAILED", second=i, user=f"u{i}") for i in range(n)]
        result = fired(event("LOGIN_FAILED", second=5, user=f"u{n}"), history)
        result = {key: value for key, value in result.items() if key == "W2"}
    elif case.startswith("w3"):
        n = 4 if case.endswith("below") else 5
        history = [event("LOGIN_FAILED", second=i) for i in range(n)]
        result = fired(event("LOGIN_SUCCESS", second=6), history)
    elif case == "w4_without_history":
        result = fired(event("LOGIN_SUCCESS", ip="192.0.2.2"))
    else:
        result = fired(event("LOGIN_SUCCESS", ip="192.0.2.2"), [event("REGISTER", ip="192.0.2.1")])
    assert result == expected


def test_contract_expected_outcome_table():
    failures = [event("LOGIN_FAILED", second=i) for i in range(20)]
    assert fired(failures[-1], failures[:-1]) == {"S1": 3, "W1": 40}
    many_users = [event("LOGIN_FAILED", second=i, user=f"u{i}") for i in range(8)]
    assert fired(many_users[-1], many_users[:-1]) == {"S1": 3, "W1": 25, "W2": 35}
    ato = [event("LOGIN_FAILED", second=i) for i in range(12)]
    login = event("LOGIN_SUCCESS", second=13, ip="192.0.2.2")
    profile = event("PROFILE_UPDATE", second=14, ip="192.0.2.2", metadata={"changed_fields": ["password"]})
    assert fired(login, ato) == {"W3": 30, "W4": 10}
    assert fired(profile, [*ato, login]) == {"S5": 10, "W5": 25}
    assert 3 + 25 + 30 + 10 + 10 + 25 >= 81
    ownership = [event("AUTHZ_DENIED", second=i, metadata={"guard": "ownership", "order_id": str(i)}) for i in range(3)]
    assert sum(fired(ownership[-1], ownership[:-1]).values()) == 50
    assert fired(event("AUTHZ_DENIED", metadata={"guard": "ownership"})) == {"S4": 15}
    assert fired(event("DATA_EXPORT", metadata={"resource": "users", "record_count": 1})) == {"S8": 10}
