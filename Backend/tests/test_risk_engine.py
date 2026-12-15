from datetime import datetime, timedelta, timezone

import pytest

from app.risk.engine import evaluate_event
from app.core.config import Settings
from app.risk import engine as risk_engine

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
    assert fired(event("AUTHZ_DENIED", metadata={"guard": "protect"})) == {"S3": 8}
    assert fired(event("AUTHZ_DENIED", metadata={"guard": "admin_or_seller"})) == {"S3": 8}
    assert fired(event("AUTHZ_DENIED", metadata={"guard": "ownership"})) == {"S4": 15}
    assert fired(event("AUTHZ_DENIED")) == {}
    assert fired(event("AUTHZ_DENIED", metadata={"guard": []})) == {}
    assert fired({"event_type": "AUTHZ_DENIED", "event_metadata": []}) == {}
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
    ("RATE_LIMITED", {}, {"S2": 10}),
    ("AUTHZ_DENIED", {"guard": "admin"}, {"S3": 8}),
    ("AUTHZ_DENIED", {"guard": "protect"}, {"S3": 8}),
    ("AUTHZ_DENIED", {"guard": "admin_or_seller"}, {"S3": 8}),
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
    malformed_orders = [event("AUTHZ_DENIED", second=i, metadata={"guard": "ownership", "order_id": [i]}) for i in range(2)]
    assert fired(event("AUTHZ_DENIED", second=2, metadata={"guard": "ownership", "order_id": {"bad": "shape"}}), malformed_orders) == {"S4": 15, "W9": 25}


@pytest.mark.parametrize("kind,metadata,expected", [
    ("RATE_LIMITED", {}, {"S2": 10}),
    ("LOGIN_FAILED", {}, {"S1": 3}),
    ("ORDER_PLACED", {"payment_method": "CARD", "first_order": True, "new_shipping_address": True, "items_total_server": 6000}, {}),
    ("ORDER_PLACED", {"payment_method": "COD", "first_order": False, "new_shipping_address": True, "items_total_server": 6000}, {"W8": 15}),
    ("ORDER_PLACED", {"payment_method": "COD", "first_order": True, "new_shipping_address": False, "items_total_server": 6000}, {"W8": 15}),
    ("ORDER_PLACED", {"payment_method": "COD", "first_order": True, "new_shipping_address": True, "items_total_server": 4999.99}, {}),
    ("ORDER_PLACED", {"payment_method": "COD", "first_order": True, "new_shipping_address": True, "items_total_server": "bad"}, {}),
    ("ORDER_PLACED", {"payment_method": "COD", "first_order": "yes", "new_shipping_address": True, "items_total_server": 6000}, {}),
    ("PROFILE_UPDATE", {"changed_fields": 42}, {}),
    ("PROFILE_UPDATE", {"changed_fields": "email"}, {}),
    ("ORDER_PLACED", {"items_total_client": 1, "items_total_server": "bad"}, {}),
])
def test_s2_and_w8_metadata_cases(kind, metadata, expected, monkeypatch):
    monkeypatch.setattr(risk_engine, "get_settings", lambda: Settings(cod_high_value_threshold=5000))
    assert fired(event(kind, metadata=metadata)) == expected


@pytest.mark.parametrize("amount,expected", [(4999.99, {}), (5000, {"W8": 15}), (5000.01, {"W8": 15})])
def test_w8_threshold_boundary(amount, expected, monkeypatch):
    monkeypatch.setattr(risk_engine, "get_settings", lambda: Settings(cod_high_value_threshold=5000))
    data = {"payment_method": "COD", "first_order": True, "new_shipping_address": True, "items_total_server": amount}
    assert fired(event("ORDER_PLACED", metadata=data)) == expected


@pytest.mark.parametrize("kind,user,ip,expected", [
    ("REVIEW_CREATED", "reviewer", "192.0.2.5", {"W10": 10}),
    ("CONTACT_SUBMITTED", None, "192.0.2.5", {"W10": 10}),
])
def test_w10_variants(kind, user, ip, expected):
    history = [event(kind, second=i, user=user, ip=ip, event_id=f"prior-{i}") for i in range(4)]
    assert fired(event(kind, second=4, user=user, ip=ip), history) == expected


@pytest.mark.parametrize("kind,user,ip,history", [
    ("REVIEW_CREATED", None, "192.0.2.5", [event("REVIEW_CREATED", second=i, user=None, event_id=f"r{i}") for i in range(4)]),
    ("REVIEW_CREATED", "reviewer", "192.0.2.5", [event("REVIEW_CREATED", second=i, user="someone-else", event_id=f"r{i}") for i in range(4)]),
    ("CONTACT_SUBMITTED", "sender", None, [event("CONTACT_SUBMITTED", second=i, ip=None, event_id=f"c{i}") for i in range(4)]),
    ("CONTACT_SUBMITTED", "sender", "192.0.2.5", [event("CONTACT_SUBMITTED", second=i, ip="192.0.2.6", event_id=f"c{i}") for i in range(4)]),
])
def test_w10_below_threshold_or_missing_subject_does_not_fire(kind, user, ip, history):
    assert "W10" not in fired(event(kind, second=4, user=user, ip=ip), history)


def test_w10_ignores_events_outside_ten_minute_window():
    history = [event("CONTACT_SUBMITTED", second=-700 + i, ip="192.0.2.5", event_id=f"old-{i}") for i in range(4)]
    assert "W10" not in fired(event("CONTACT_SUBMITTED", ip="192.0.2.5"), history)


def test_takeover_then_high_value_cod_order_reaches_critical(monkeypatch):
    monkeypatch.setattr(risk_engine, "get_settings", lambda: Settings(cod_high_value_threshold=5000))
    history = [event("LOGIN_FAILED", second=i) for i in range(5)]
    login = event("LOGIN_SUCCESS", second=6, ip="192.0.2.2")
    assert fired(login, history) == {"W3": 30, "W4": 10}
    order = event("ORDER_PLACED", second=7, ip="192.0.2.2", metadata={
        "payment_method": "COD", "first_order": True, "new_shipping_address": True, "items_total_server": 5000,
    })
    result = evaluate_event(order, [*history, login])
    assert {rule.rule_id: rule.points for rule in result} == {"W8": 30}
    accumulated = {"S1": 3, "W1": 25, "W3": 30, "W4": 10, "W8": 30}
    score = min(100, sum(accumulated.values()))
    assert next(name for maximum, name in ((30, "LOW"), (60, "MEDIUM"), (80, "HIGH"), (100, "CRITICAL")) if score <= maximum) == "CRITICAL"


def test_w8_does_not_use_anomalous_login_outside_its_window(monkeypatch):
    monkeypatch.setattr(risk_engine, "get_settings", lambda: Settings(cod_high_value_threshold=5000))
    failures = [event("LOGIN_FAILED", second=-1905 + i) for i in range(5)]
    login = event("LOGIN_SUCCESS", second=-1900, ip="192.0.2.2")
    order = event("ORDER_PLACED", ip="192.0.2.2", metadata={"payment_method": "COD", "first_order": True, "new_shipping_address": True, "items_total_server": 5000})
    assert fired(order, [*failures, login]) == {"W8": 15}


def test_w4_long_prior_history_still_marks_anomalous_login_for_w5_and_w8(monkeypatch):
    monkeypatch.setattr(risk_engine, "get_settings", lambda: Settings(cod_high_value_threshold=5000))
    old_register = event("REGISTER", second=-7200, ip="192.0.2.1")
    new_ip_login = event("LOGIN_SUCCESS", second=-120, ip="192.0.2.99")
    assert fired(new_ip_login, [old_register]) == {"W4": 10}
    profile = event("PROFILE_UPDATE", second=-60, ip="192.0.2.99", metadata={"changed_fields": ["password"]})
    assert fired(profile, [old_register, new_ip_login]) == {"S5": 10, "W5": 25}
    cod_order = event("ORDER_PLACED", second=0, ip="192.0.2.99", metadata={
        "payment_method": "COD", "first_order": True, "new_shipping_address": False, "items_total_server": 5000,
    })
    assert fired(cod_order, [old_register, new_ip_login]) == {"W8": 30}
    assert fired(event("ORDER_PLACED", second=0, user=None, ip="192.0.2.99", metadata={
        "payment_method": "COD", "first_order": True, "new_shipping_address": False, "items_total_server": 5000,
    }), [event("LOGIN_SUCCESS", second=-60, user=None, ip="192.0.2.99")]) == {"W8": 15}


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
    assert next(rule.subject_key for rule in evaluate_event(failures[-1], failures[:-1]) if rule.rule_id == "W1") == "192.0.2.1"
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
