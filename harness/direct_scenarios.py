from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class DirectScenario:
    name: str
    ip: str
    events: list[dict[str, Any]]
    expected_rules: list[str]
    expected_severity: str | None
    subject: str
    expected_event_count: int


def make_event(application_id: str, event_type: str, user: str | None, ip: str, metadata: dict | None = None) -> dict:
    return {
        "application_id": application_id,
        "event_type": event_type,
        "user_identifier": user,
        "ip_address": ip,
        "user_agent": "Sentinel scenario harness",
        "device_name": None,
        "location": None,
        "metadata": metadata or {},
    }


def make_scenarios(application_id: str, run_id: str) -> list[DirectScenario]:
    actor = f"harness-{run_id}-ato-admin"
    prior_ip, ato_ip = "203.0.113.21", "203.0.113.22"
    failed = lambda user, ip: make_event(application_id, "LOGIN_FAILED", user, ip, {"reason": "bad_password"})
    events1 = [failed(f"harness-{run_id}-spray1", "203.0.113.11") for _ in range(20)]
    stuff_ip = "198.51.100.18"
    events2 = [failed(f"harness-{run_id}-stuff-{index}", stuff_ip) for index in range(8)]
    events3 = [
        make_event(application_id, "REGISTER", actor, prior_ip),
        make_event(application_id, "LOGIN_SUCCESS", actor, prior_ip, {"role": "admin"}),
        # Failures come from the known IP so the successful login's new IP is genuinely unseen for W4.
        *[failed(actor, prior_ip) for _ in range(12)],
        make_event(application_id, "LOGIN_SUCCESS", actor, ato_ip, {"role": "admin"}),
        make_event(application_id, "PROFILE_UPDATE", actor, ato_ip, {"changed_fields": ["password"]}),
    ]
    events4 = [
        make_event(application_id, "ROLE_CHANGE", actor, ato_ip, {
            "target_user_id": f"harness-{run_id}-target",
            "changes": {"isAdminSeller": {"from": False, "to": True}},
        }),
        make_event(application_id, "DATA_EXPORT", actor, ato_ip, {"resource": "users", "record_count": 8}),
    ]
    enum_user, enum_ip = f"harness-{run_id}-enum", "203.0.113.51"
    events5 = [
        make_event(application_id, "AUTHZ_DENIED", enum_user, enum_ip, {
            "guard": "ownership", "route": "/api/orders/:id", "method": "GET", "order_id": f"order-{index}",
        })
        for index in range(6)
    ]
    events6 = [make_event(application_id, "ORDER_PLACED", f"harness-{run_id}-tamper", "203.0.113.61", {
        "order_id": f"order-{run_id}-tampered", "payment_method": "COD", "items_count": 1,
        "items_total_client": 480, "items_total_server": 500, "first_order": True, "new_shipping_address": True,
    })]
    events7 = [make_event(application_id, "AUTHZ_DENIED", f"harness-{run_id}-seller", "203.0.113.71", {
        "guard": "ownership", "route": "/api/orders/:id/deliver", "method": "PUT", "order_id": f"order-{run_id}-seller",
    })]
    events8 = [make_event(application_id, "DATA_EXPORT", f"harness-{run_id}-single-admin", "203.0.113.81", {
        "resource": "users", "record_count": 8,
    })]
    events9 = [make_event(application_id, "ORDER_PLACED", actor, ato_ip, {
        "order_id": f"order-{run_id}-cod-fraud", "payment_method": "COD", "items_count": 1,
        "items_total_client": 6000, "items_total_server": 6000, "first_order": True, "new_shipping_address": True,
    })]
    return [
        DirectScenario("20 failed logins, one IP", "203.0.113.11", events1, ["S1", "W1"], "MEDIUM", "203.0.113.11", 20),
        DirectScenario("credential stuffing, 8 identifiers", stuff_ip, events2, ["S1", "W1", "W2"], "HIGH", stuff_ip, 8),
        DirectScenario("account takeover and password change", ato_ip, events3, ["S1", "W1", "W3", "W4", "S5", "W5"], "CRITICAL", actor, 2),
        DirectScenario("takeover, role change, user export", ato_ip, events4, ["S1", "W1", "W3", "W4", "S5", "W5", "S6", "W6", "S8", "W7"], "CRITICAL", actor, 4),
        DirectScenario("order enumeration", enum_ip, events5, ["S4", "W9"], "MEDIUM", enum_user, 6),
        DirectScenario("client total below server total", "203.0.113.61", events6, ["S9"], "MEDIUM", f"harness-{run_id}-tamper", 1),
        DirectScenario("seller attempts another seller delivery", "203.0.113.71", events7, ["S4"], None, f"harness-{run_id}-seller", 1),
        DirectScenario("single admin user export", "203.0.113.81", events8, ["S8"], None, f"harness-{run_id}-single-admin", 1),
        DirectScenario("COD after anomalous login", ato_ip, events9, ["W8"], "CRITICAL", actor, 5),
    ]
