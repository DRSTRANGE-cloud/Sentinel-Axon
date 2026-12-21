from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Iterable

from app.core.config import get_settings
from app.risk.rules import DEFAULT_CONFIG, RuleConfig


@dataclass(frozen=True)
class FiredRule:
    rule_id: str
    points: int
    event_ids: tuple[str, ...] = ()
    subject_key: str | None = None


def _get(event: Any, key: str, default: Any = None) -> Any:
    if isinstance(event, dict):
        return event.get(key, default)
    return getattr(event, key, default)


def _metadata(event: Any) -> dict[str, Any]:
    value = _get(event, "event_metadata", _get(event, "metadata", {}))
    return value if isinstance(value, dict) else {}


def _time(event: Any) -> datetime:
    value = _get(event, "created_at")
    if not isinstance(value, datetime):
        return datetime.min.replace(tzinfo=timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _within(event: Any, current: Any, minutes: int) -> bool:
    delta = _time(current) - _time(event)
    return timedelta(0) <= delta <= timedelta(minutes=minutes)


def _failed(events: Iterable[Any]) -> list[Any]:
    return [event for event in events if _get(event, "event_type") == "LOGIN_FAILED"]


def _anomalous_success(events: list[Any], login: Any, cfg: RuleConfig | None = None) -> bool:
    cfg = cfg or DEFAULT_CONFIG
    if _get(login, "event_type") != "LOGIN_SUCCESS":
        return False
    prior_all = [event for event in events if _time(event) < _time(login)]
    prior_w3 = [event for event in prior_all if _within(event, login, cfg.window["W3"].window_minutes)]
    user, ip = _get(login, "user_identifier"), _get(login, "ip_address")
    failures = _failed(prior_w3)
    threshold = cfg.window["W3"].threshold
    fired_w3 = (user is not None and sum(_get(e, "user_identifier") == user for e in failures) >= threshold) or (
        ip is not None and sum(_get(e, "ip_address") == ip for e in failures) >= threshold
    )
    user_history = [event for event in prior_all if user is not None and _get(event, "user_identifier") == user]
    fired_w4 = bool(user_history and ip is not None and all(_get(event, "ip_address") != ip for event in user_history))
    return fired_w3 or fired_w4


def evaluate_event(event: Any, history: Iterable[Any] = (), config: RuleConfig | None = None) -> list[FiredRule]:
    """Evaluate implemented contract rules for this event. No database or I/O."""
    cfg = config or DEFAULT_CONFIG
    previous = list(history)
    # Include the triggering event for threshold rules, but never count its ID twice.
    event_id = _get(event, "id")
    events = [e for e in previous if not event_id or _get(e, "id") != event_id] + [event]
    kind = _get(event, "event_type")
    user, ip = _get(event, "user_identifier"), _get(event, "ip_address")
    metadata = _metadata(event)
    fired: dict[str, int] = {}
    rule_subjects: dict[str, str | None] = {}

    if kind == "RATE_LIMITED":
        fired["S2"] = cfg.single["S2"].points
    if kind == "LOGIN_FAILED":
        fired["S1"] = cfg.single["S1"].points
    guard = metadata.get("guard")
    if kind == "AUTHZ_DENIED" and isinstance(guard, str) and guard in {"protect", "admin", "admin_or_seller", "ownership"}:
        rule_id = "S4" if guard == "ownership" else "S3"
        fired[rule_id] = cfg.single[rule_id].points
    changed_fields = metadata.get("changed_fields")
    valid_changed_fields = isinstance(changed_fields, (list, tuple, set, frozenset)) and all(isinstance(item, str) for item in changed_fields)
    if kind == "PROFILE_UPDATE" and valid_changed_fields and set(changed_fields) & {"email", "password"}:
        fired["S5"] = cfg.single["S5"].points
    if kind == "ROLE_CHANGE":
        fired["S6"] = cfg.single["S6"].points
    if kind == "ADMIN_ACTION":
        fired["S7"] = cfg.single["S7"].points
    if kind == "DATA_EXPORT":
        fired["S8"] = cfg.s8_large_export_points if _int(metadata.get("record_count")) >= cfg.s8_large_export_count else cfg.single["S8"].points
    if kind == "ORDER_PLACED":
        client_total, server_total = metadata.get("items_total_client"), metadata.get("items_total_server")
        client_amount, server_amount = _valid_decimal(client_total), _valid_decimal(server_total)
        if client_amount is not None and server_amount is not None and abs(client_amount - server_amount) > Decimal(str(cfg.order_total_tolerance)):
            fired["S9"] = cfg.single["S9"].points
        payment_method = metadata.get("payment_method")
        first_order = metadata.get("first_order")
        new_address = metadata.get("new_shipping_address")
        amount = _valid_decimal(server_total)
        if (
            payment_method == "COD"
            and isinstance(first_order, bool) and isinstance(new_address, bool)
            and (first_order or new_address)
            and amount is not None
            and amount >= Decimal(str(cfg.cod_high_value_threshold if cfg.cod_high_value_threshold is not None else get_settings().cod_high_value_threshold))
        ):
            w8 = cfg.window["W8"]
            fired["W8"] = w8.points
            rule_subjects["W8"] = user
            anomalous_login = user is not None and any(
                _get(item, "event_type") == "LOGIN_SUCCESS"
                and _get(item, "user_identifier") == user
                and _within(item, event, w8.window_minutes)
                and _anomalous_success(previous, item, cfg)
                for item in previous
            )
            if anomalous_login:
                fired["W8"] = cfg.w8_anomalous_points

    w1 = cfg.window["W1"]
    recent5 = [e for e in events if kind == "LOGIN_FAILED" and _get(e, "event_type") == "LOGIN_FAILED" and _within(e, event, w1.window_minutes)]
    if kind == "LOGIN_FAILED" and (
        (ip is not None and sum(_get(e, "ip_address") == ip for e in recent5) >= w1.threshold)
        or (user is not None and sum(_get(e, "user_identifier") == user for e in recent5) >= w1.threshold)
    ):
        matching_count = max(
            sum(_get(e, "ip_address") == ip for e in recent5) if ip is not None else 0,
            sum(_get(e, "user_identifier") == user for e in recent5) if user is not None else 0,
        )
        fired["W1"] = cfg.w1_escalation_points if matching_count >= cfg.w1_escalation_count else w1.points
        user_count = sum(_get(e, "user_identifier") == user for e in recent5) if user is not None else 0
        ip_count = sum(_get(e, "ip_address") == ip for e in recent5) if ip is not None else 0
        if ip_count >= w1.threshold:
            rule_subjects["W1"] = str(ip)
        elif user_count >= w1.threshold:
            rule_subjects["W1"] = user
        else:
            rule_subjects["W1"] = str(ip) if ip is not None else user

    w2 = cfg.window["W2"]
    recent10 = [e for e in events if kind == "LOGIN_FAILED" and _get(e, "event_type") == "LOGIN_FAILED" and _within(e, event, w2.window_minutes)]
    if kind == "LOGIN_FAILED" and ip is not None:
        distinct = {_get(e, "user_identifier") for e in recent10 if _get(e, "ip_address") == ip and _get(e, "user_identifier")}
        if len(distinct) >= w2.threshold:
            fired["W2"] = w2.points
            rule_subjects["W2"] = str(ip)

    if kind == "LOGIN_SUCCESS":
        w3 = cfg.window["W3"]
        failures = _failed([e for e in previous if _within(e, event, w3.window_minutes)])
        if (user is not None and sum(_get(e, "user_identifier") == user for e in failures) >= w3.threshold) or (
            ip is not None and sum(_get(e, "ip_address") == ip for e in failures) >= w3.threshold
        ):
            fired["W3"] = cfg.window["W3"].points
            user_count = sum(_get(e, "user_identifier") == user for e in failures) if user is not None else 0
            rule_subjects["W3"] = user if user_count >= w3.threshold else (str(ip) if ip is not None else user)
        user_history = [e for e in previous if user is not None and _get(e, "user_identifier") == user]
        if user_history and ip is not None and all(_get(e, "ip_address") != ip for e in user_history):
            fired["W4"] = cfg.window["W4"].points
            rule_subjects["W4"] = user

    anomalies = [e for e in previous if kind in {"PROFILE_UPDATE", "ROLE_CHANGE", "DATA_EXPORT"} and _anomalous_success(previous, e, cfg)]
    anomalous_recent = [e for e in anomalies if user is not None and _get(e, "user_identifier") == user]
    if kind == "PROFILE_UPDATE" and fired.get("S5") and any(_within(e, event, cfg.window["W5"].window_minutes) for e in anomalous_recent):
        fired["W5"] = cfg.window["W5"].points
        rule_subjects["W5"] = user
    if kind == "ROLE_CHANGE" and any(_within(e, event, cfg.window["W6"].window_minutes) for e in anomalous_recent):
        fired["W6"] = cfg.window["W6"].points
        rule_subjects["W6"] = user
    if kind == "DATA_EXPORT":
        prior_w6 = any(_get(e, "event_type") == "ROLE_CHANGE" and _get(e, "user_identifier") == user and _within(e, event, cfg.window["W7"].window_minutes) and _has_anomalous_prior(previous, e, cfg) for e in previous)
        if any(_within(e, event, cfg.window["W7"].window_minutes) for e in anomalous_recent) or prior_w6:
            fired["W7"] = cfg.window["W7"].points
            rule_subjects["W7"] = user

    if kind == "AUTHZ_DENIED":
        w9 = cfg.window["W9"]
        denials = [e for e in events if _get(e, "event_type") == "AUTHZ_DENIED" and _within(e, event, w9.window_minutes)]
        user_denials = user is not None and sum(_get(e, "user_identifier") == user for e in denials) >= w9.threshold
        ip_denials = ip is not None and sum(_get(e, "ip_address") == ip for e in denials) >= w9.threshold
        if user_denials or ip_denials:
            ownership_orders = set()
            for denial in denials:
                denial_metadata = _metadata(denial)
                order_id = denial_metadata.get("order_id")
                if denial_metadata.get("guard") == "ownership" and isinstance(order_id, (str, int)) and order_id:
                    ownership_orders.add(str(order_id))
            fired["W9"] = cfg.w9_ownership_points if len(ownership_orders) >= w9.threshold else w9.points
            rule_subjects["W9"] = user if user_denials and user is not None else (str(ip) if ip is not None else user)

    w10 = cfg.window["W10"]
    if kind in {"REVIEW_CREATED", "CONTACT_SUBMITTED"}:
        key = user if kind == "REVIEW_CREATED" else (str(ip) if ip is not None else None)
        if key is not None:
            matching = [
                item for item in events
                if _get(item, "event_type") == kind
                and _within(item, event, w10.window_minutes)
                and ( _get(item, "user_identifier") == user if kind == "REVIEW_CREATED" else _get(item, "ip_address") == ip )
            ]
            if len(matching) >= w10.threshold:
                fired["W10"] = w10.points
                rule_subjects["W10"] = str(key)

    contributors: dict[str, list[Any]] = {rule_id: [event] for rule_id in fired if rule_id.startswith("S")}
    if "W1" in fired:
        contributors["W1"] = [e for e in recent5 if (ip is not None and _get(e, "ip_address") == ip) or (user is not None and _get(e, "user_identifier") == user)]
    if "W2" in fired:
        contributors["W2"] = [e for e in recent10 if _get(e, "ip_address") == ip]
    if "W3" in fired:
        contributors["W3"] = [*failures, event]
    if "W4" in fired:
        contributors["W4"] = [*user_history, event]
    if "W5" in fired:
        contributors["W5"] = [*anomalous_recent, event]
    if "W6" in fired:
        contributors["W6"] = [*anomalous_recent, event]
    if "W7" in fired:
        contributors["W7"] = [*anomalous_recent, event]
    if "W9" in fired:
        contributors["W9"] = denials
    if "W10" in fired:
        contributors["W10"] = matching
    result = []
    for rule_id, points in fired.items():
        if rule_id in cfg.disabled_rules:
            continue
        ids = tuple(sorted({str(_get(item, "id")) for item in contributors.get(rule_id, [event]) if _get(item, "id") is not None}))
        result.append(FiredRule(rule_id, points, ids, rule_subjects.get(rule_id)))
    return result


def _has_anomalous_prior(events: list[Any], event: Any, cfg: RuleConfig | None = None) -> bool:
    cfg = cfg or DEFAULT_CONFIG
    user = _get(event, "user_identifier")
    return any(_get(e, "user_identifier") == user and _within(e, event, cfg.window["W7"].window_minutes) and _anomalous_success(events, e, cfg) for e in events)


def _int(value: Any) -> int:
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        return 0


def _valid_decimal(value: Any) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return None
    return result if result.is_finite() else None
