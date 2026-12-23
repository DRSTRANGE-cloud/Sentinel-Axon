from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable

# Fixed start time so results are reproducible. Tests that compare with the real ingestion path pass their own.
DEFAULT_BASE_TIME = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)


@dataclass(frozen=True)
class Scenario:
    id: str
    name: str
    description: str
    label: str  # "malicious" must be detected, "benign" must not, "observe" is excluded from precision/recall
    expected_incident: bool  # what the shipped rules do today
    expected_severity: str | None
    required_rules: tuple[str, ...]
    build: Callable[[datetime], list[dict]]
    known_limitation: str | None = None


def _ev(base: datetime, seconds: int, kind: str, user: str | None = None, ip: str | None = None, **metadata) -> dict:
    return {
        "event_type": kind,
        "user_identifier": user,
        "ip_address": ip,
        "created_at": base + timedelta(seconds=seconds),
        "event_metadata": metadata,
    }


def _brute_force(base):
    return [_ev(base, i * 5, "LOGIN_FAILED", "shopper-17", "203.0.113.20", reason="bad_password") for i in range(20)]


def _credential_stuffing(base):
    return [_ev(base, i * 10, "LOGIN_FAILED", f"stuffed-{i + 1}", "203.0.113.31", reason="bad_password") for i in range(8)]


def _takeover(base, user="victim-42", home="198.51.100.42", attacker="203.0.113.77", failures=12):
    events = [_ev(base, 0, "LOGIN_SUCCESS", user, home, role="buyer")]
    events += [_ev(base, 60 + i * 4, "LOGIN_FAILED", user, attacker, reason="bad_password") for i in range(failures)]
    events.append(_ev(base, 60 + failures * 4 + 20, "LOGIN_SUCCESS", user, attacker, role="buyer"))
    return events


def _account_takeover(base):
    events = _takeover(base)
    events.append(_ev(base, 170, "PROFILE_UPDATE", "victim-42", "203.0.113.77", changed_fields=["password"]))
    return events


def _takeover_escalation(base):
    events = _account_takeover(base)
    events.append(_ev(base, 200, "ROLE_CHANGE", "victim-42", "203.0.113.77", target_user_id="acct-9", changes={"isAdmin": {"from": False, "to": True}}))
    events.append(_ev(base, 230, "DATA_EXPORT", "victim-42", "203.0.113.77", resource="users", record_count=250))
    return events


def _cod_after_takeover(base):
    events = _takeover(base, user="victim-77", failures=8)
    events.append(_ev(
        base, 170, "ORDER_PLACED", "victim-77", "203.0.113.77", order_id="ord-900", payment_method="COD", items_count=3,
        items_total_client=8000, items_total_server=8000, first_order=False, new_shipping_address=True,
    ))
    return events


def _order_enumeration(base):
    return [
        _ev(base, i * 8, "AUTHZ_DENIED", "snoop-9", "198.51.100.90", guard="ownership", route="/api/orders/:id", method="GET", order_id=f"ord-{i + 1}")
        for i in range(6)
    ]


def _price_tampering(base):
    return [_ev(
        base, 0, "ORDER_PLACED", "cheapskate-3", "198.51.100.33", order_id="ord-12", payment_method="PayPal", items_count=2,
        items_total_client=49.0, items_total_server=990.0, first_order=False, new_shipping_address=False,
    )]


def _slow_brute_force(base):
    return [_ev(base, i * 300, "LOGIN_FAILED", "target-5", "203.0.113.99", reason="bad_password") for i in range(12)]


def _normal_shopper(base):
    return [
        _ev(base, 0, "REGISTER", "newbie-1", "198.51.100.5"),
        _ev(base, 20, "LOGIN_SUCCESS", "newbie-1", "198.51.100.5", role="buyer"),
        _ev(base, 120, "ORDER_PLACED", "newbie-1", "198.51.100.5", order_id="ord-1", payment_method="COD", items_count=2,
            items_total_client=450, items_total_server=450, first_order=True, new_shipping_address=False),
        _ev(base, 300, "REVIEW_CREATED", "newbie-1", "198.51.100.5", product_id="prod-4", rating=5),
        _ev(base, 400, "LOGOUT", "newbie-1", "198.51.100.5"),
    ]


def _forgotten_password(base):
    return [
        _ev(base, 0, "LOGIN_FAILED", "forgetful-2", "198.51.100.14", reason="bad_password"),
        _ev(base, 15, "LOGIN_FAILED", "forgetful-2", "198.51.100.14", reason="bad_password"),
        _ev(base, 40, "LOGIN_SUCCESS", "forgetful-2", "198.51.100.14", role="buyer"),
    ]


def _admin_user_listing(base):
    return [_ev(base, 0, "DATA_EXPORT", "owner-admin", "198.51.100.8", resource="users", record_count=40)]


def _shared_office_ip(base):
    return [_ev(base, i * 20, "LOGIN_FAILED", f"staff-{i + 1}", "192.0.2.80", reason="bad_password") for i in range(6)]


def _seller_cross_delivery(base):
    return [_ev(base, 0, "AUTHZ_DENIED", "seller-2", "198.51.100.61", guard="ownership", route="/api/orders/:id/deliver", method="PUT", order_id="ord-77")]


def _review_burst(base):
    return [_ev(base, i * 20, "REVIEW_CREATED", "reviewer-3", "198.51.100.70", product_id=f"prod-{i}", rating=5) for i in range(6)]


def _contact_spam(base):
    return [_ev(base, i * 30, "CONTACT_SUBMITTED", None, "203.0.113.200") for i in range(6)]


def _distributed_brute_force(base):
    return [_ev(base, i * 6, "LOGIN_FAILED", "victim-dist", f"203.0.113.{10 + i}", reason="bad_password") for i in range(12)]


def _slow_credential_stuffing(base):
    return [_ev(base, i * 240, "LOGIN_FAILED", f"slow-acct-{i + 1}", "203.0.113.150", reason="bad_password") for i in range(8)]


def _takeover_without_change(base):
    return _takeover(base, user="victim-quiet", home="198.51.100.51", attacker="203.0.113.88", failures=10)


def _admin_bulk_reads(base):
    return [_ev(base, i * 90, "DATA_EXPORT", "admin-export", "198.51.100.92", resource="users", record_count=150) for i in range(3)]


def _new_ip_login(base):
    return [
        _ev(base, 0, "LOGIN_SUCCESS", "traveler-1", "198.51.100.12", role="buyer"),
        _ev(base, 1800, "LOGIN_SUCCESS", "traveler-1", "203.0.113.210", role="buyer"),
    ]


def _quiet_privilege_escalation(base):
    return [
        _ev(base, 0, "LOGIN_SUCCESS", "insider-1", "198.51.100.64", role="admin"),
        _ev(base, 120, "ROLE_CHANGE", "insider-1", "198.51.100.64", target_user_id="acct-22", changes={"isAdmin": {"from": False, "to": True}}),
    ]


def _legit_admin_role_change(base):
    return [
        _ev(base, 0, "LOGIN_SUCCESS", "ops-admin", "198.51.100.15", role="admin"),
        _ev(base, 90, "ROLE_CHANGE", "ops-admin", "198.51.100.15", target_user_id="staff-9", changes={"isSeller": {"from": False, "to": True}}),
    ]


def _returning_customer_high_cod(base):
    return [
        _ev(base, 0, "LOGIN_SUCCESS", "loyal-buyer", "198.51.100.25", role="buyer"),
        _ev(base, 60, "ORDER_PLACED", "loyal-buyer", "198.51.100.25", order_id="ord-500", payment_method="COD", items_count=4,
            items_total_client=9000, items_total_server=9000, first_order=False, new_shipping_address=False),
    ]


def _owner_password_change(base):
    return [
        _ev(base, 0, "LOGIN_SUCCESS", "careful-user", "198.51.100.30", role="buyer"),
        _ev(base, 120, "PROFILE_UPDATE", "careful-user", "198.51.100.30", changed_fields=["password"]),
    ]


SCENARIOS: tuple[Scenario, ...] = (
    Scenario("brute_force", "Brute force", "20 failed logins against one account from one IP in under two minutes.",
             "malicious", True, "MEDIUM", ("S1", "W1"), _brute_force),
    Scenario("credential_stuffing", "Credential stuffing", "One failed login each for 8 different accounts from one IP.",
             "malicious", True, "HIGH", ("S1", "W1", "W2"), _credential_stuffing),
    Scenario("account_takeover", "Account takeover", "A known customer logs in from home, then 12 failures and a success from a new IP, then the password is changed.",
             "malicious", True, "CRITICAL", ("S1", "W1", "W3", "S5", "W5"), _account_takeover),
    Scenario("takeover_escalation", "Takeover with escalation", "The takeover continues: a role change and a bulk read of all users.",
             "malicious", True, "CRITICAL", ("S1", "W1", "W3", "S5", "W5", "S6", "W6", "S8", "W7"), _takeover_escalation),
    Scenario("cod_after_takeover", "COD fraud after takeover", "After a takeover, a high-value cash-on-delivery order ships to a new address.",
             "malicious", True, "CRITICAL", ("S1", "W1", "W3", "W8"), _cod_after_takeover),
    Scenario("order_enumeration", "Order enumeration", "One user asks for six other customers' orders and is refused each time.",
             "malicious", True, "MEDIUM", ("S4", "W9"), _order_enumeration),
    Scenario("price_tampering", "Price tampering", "The browser reports a 49.00 total for a 990.00 order.",
             "malicious", True, "MEDIUM", ("S9",), _price_tampering),
    Scenario("slow_brute_force", "Slow brute force", "12 failed logins against one account, one every 5 minutes.",
             "malicious", False, None, (), _slow_brute_force,
             known_limitation="Known blind spot: the failures are spread wider than the brute-force window, so no rule adds up. Try widening W1's window and raising its points."),
    Scenario("normal_shopper", "Normal shopper", "Register, log in, place a small order, review, log out.",
             "benign", False, None, (), _normal_shopper),
    Scenario("forgotten_password", "Forgotten password", "Two failed logins, then a success from the same IP.",
             "benign", False, None, (), _forgotten_password),
    Scenario("admin_user_listing", "Admin lists users", "An admin opens the user list once.",
             "benign", False, None, (), _admin_user_listing),
    Scenario("shared_office_ip", "Shared office network", "Six colleagues each mistype a password once behind the same office IP.",
             "benign", True, "HIGH", ("S1", "W1", "W2"), _shared_office_ip,
             known_limitation="Known false positive: many accounts failing from one IP looks like credential stuffing. Try raising W2's threshold."),
    Scenario("seller_cross_delivery", "Seller marks someone else's order delivered", "A single ownership denial.",
             "observe", False, None, ("S4",), _seller_cross_delivery),
    Scenario("review_burst", "Review burst", "Six reviews from one account in two minutes.",
             "observe", False, None, ("W10",), _review_burst),
    Scenario("contact_spam", "Contact form spam", "Six contact submissions from one IP.",
             "observe", False, None, ("W10",), _contact_spam),
    Scenario("distributed_brute_force", "Distributed brute force", "12 failed logins against one account spread across 12 different IPs.",
             "malicious", False, None, ("S1", "W1"), _distributed_brute_force,
             known_limitation="Known blind spot: S1 (3) + W1 (25) totals 28, below the 40-point incident threshold, and 12 failures stay below W1's escalation count."),
    Scenario("slow_credential_stuffing", "Slow credential stuffing", "One failed login every 4 minutes for 8 different accounts from one IP.",
             "malicious", False, None, ("S1",), _slow_credential_stuffing,
             known_limitation="Known blind spot: the failures are spaced wider than W2's window, so only individual S1 events fire."),
    Scenario("takeover_without_change", "Takeover without profile change", "A known account sees failures and a success from a new IP without changing its password.",
             "malicious", True, "MEDIUM", ("S1", "W1", "W3"), _takeover_without_change),
    Scenario("admin_bulk_reads", "Repeated admin bulk reads", "An admin exports 150 user records three times within a few minutes.",
             "malicious", False, None, ("S8",), _admin_bulk_reads,
             known_limitation="Known blind spot: S8 is counted once per incident (25 points) and does not reach the 40-point threshold without an anomalous login (W7)."),
    Scenario("new_ip_login", "Login from a new IP", "A successful login from a new IP with no preceding failures.",
             "observe", False, None, ("W4",), _new_ip_login),
    Scenario("quiet_privilege_escalation", "Quiet privilege escalation", "A role change performed with no prior login anomaly.",
             "observe", True, "MEDIUM", ("S6",), _quiet_privilege_escalation,
             known_limitation="Without a preceding login anomaly, this cannot be told apart from a legitimate admin role change."),
    Scenario("legit_admin_role_change", "Legitimate admin role change", "An admin logs in normally and grants seller access to a staff member.",
             "benign", True, "MEDIUM", ("S6",), _legit_admin_role_change,
             known_limitation="Known false positive: S6 alone is 40 points, which meets the incident threshold even without a preceding login anomaly."),
    Scenario("returning_customer_high_cod", "Returning customer high-value COD", "A returning customer places a COD order above the threshold to an existing address.",
             "benign", False, None, (), _returning_customer_high_cod),
    Scenario("owner_password_change", "Owner password change", "A customer logs in normally and updates their own password once.",
             "benign", False, None, ("S5",), _owner_password_change),
)

BY_ID = {scenario.id: scenario for scenario in SCENARIOS}


def build_events(scenario: Scenario, base: datetime = DEFAULT_BASE_TIME) -> list[dict]:
    events = scenario.build(base)
    for index, event in enumerate(events):
        event["id"] = f"{scenario.id}-{index:02d}"
    return events
