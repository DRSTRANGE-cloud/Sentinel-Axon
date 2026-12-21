from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from app.risk.engine import evaluate_event
from app.risk.rules import (
    DEFAULT_CONFIG,
    INCIDENT_SCORE_CAP,
    INCIDENT_WINDOW_MINUTES,
    SEVERITY_BANDS,
    WINDOW_TRIGGER_TYPES,
    RuleConfig,
)


@dataclass
class SimIncident:
    subject: str
    created_at: datetime
    last_event_at: datetime
    breakdown: list[dict] = field(default_factory=list)
    score: int = 0
    severity: str = "LOW"
    status: str = "open"

    def event_ids(self) -> list[str]:
        return sorted({event_id for item in self.breakdown for event_id in item["event_ids"]})


@dataclass
class SimEvent:
    index: int
    id: str
    event_type: str
    user_identifier: str | None
    ip_address: str | None
    created_at: datetime
    fired: list[dict]
    risk_points: int


@dataclass
class SimulationResult:
    events: list[SimEvent]
    incidents: list[SimIncident]

    @property
    def detected(self) -> bool:
        return bool(self.incidents)

    @property
    def top(self) -> SimIncident | None:
        return max(self.incidents, key=lambda incident: incident.score, default=None)


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def simulate(events: list[dict[str, Any]], config: RuleConfig | None = None, default_min_score: int = 40) -> SimulationResult:
    """Replay events through the rules engine and form incidents in memory.

    This mirrors app.services.event_ingestion (history window, subject choice, merge window,
    accumulation of earlier firings) without a database. tests/test_lab.py proves the two agree.
    """
    cfg = config or DEFAULT_CONFIG
    min_score = cfg.incident_min_score if cfg.incident_min_score is not None else default_min_score
    window = timedelta(minutes=INCIDENT_WINDOW_MINUTES)
    ordered = sorted(
        ({**event, "created_at": _utc(event["created_at"])} for event in events),
        key=lambda event: event["created_at"],
    )
    incidents: list[SimIncident] = []
    results: list[SimEvent] = []
    for index, event in enumerate(ordered):
        earlier = ordered[:index]
        history = [item for item in earlier if event["created_at"] - item["created_at"] <= window] if event["event_type"] in WINDOW_TRIGGER_TYPES else []
        fired = evaluate_event(event, history, cfg)
        risk_points = sum(rule.points for rule in fired if rule.rule_id.startswith("S"))
        results.append(SimEvent(
            index=index, id=str(event["id"]), event_type=event["event_type"], user_identifier=event.get("user_identifier"),
            ip_address=event.get("ip_address"), created_at=event["created_at"],
            fired=[{"rule_id": rule.rule_id, "points": rule.points} for rule in fired], risk_points=risk_points,
        ))
        if fired:
            _form_or_merge(incidents, event, history, fired, cfg, min_score, window)
    return SimulationResult(events=results, incidents=incidents)


def _form_or_merge(incidents: list[SimIncident], event: dict, history: list[dict], fired: list, cfg: RuleConfig, min_score: int, window: timedelta) -> None:
    now = event["created_at"]
    user = event.get("user_identifier")
    ip_subject = str(event["ip_address"]) if event.get("ip_address") else None
    keyed = [rule.subject_key for rule in fired if rule.rule_id.startswith("W") and rule.subject_key]
    subject = next((value for value in keyed if value == user), None)
    if subject is None:
        subject = next(iter(keyed), None)
    if subject is None:
        subject = user or ip_subject
    if not subject:
        return

    active = [i for i in incidents if i.status == "open" and i.last_event_at >= now - window]
    prior = max((i for i in active if i.subject == subject), key=lambda i: i.last_event_at, default=None)
    if prior is None and user and ip_subject:
        prior = max((i for i in active if i.subject == ip_subject), key=lambda i: i.last_event_at, default=None)
        if prior is not None:
            prior.subject = user
    if prior is None:
        for old in incidents:
            if old.status == "open" and old.subject in {value for value in (subject, ip_subject) if value} and old.last_event_at < now - window:
                old.status = "resolved"

    breakdown = [dict(item, event_ids=list(item["event_ids"])) for item in (prior.breakdown if prior else [])]
    by_id = {item["rule_id"]: item for item in breakdown}
    if prior is None:
        cutoff = now - window
        ordered_history = sorted((item for item in history if item["created_at"] >= cutoff), key=lambda item: item["created_at"])
        relevant = [
            item for item in ordered_history
            if (user is not None and item.get("user_identifier") == user)
            or (ip_subject is not None and item.get("ip_address") is not None and str(item["ip_address"]) == ip_subject)
        ]
        for historical in relevant:
            before = [item for item in ordered_history if item["created_at"] < historical["created_at"]]
            for rule in evaluate_event(historical, before, cfg):
                _append(breakdown, by_id, rule, historical["id"])
    for rule in fired:
        _append(breakdown, by_id, rule, event["id"])

    score = min(INCIDENT_SCORE_CAP, sum(int(item["points"]) for item in breakdown))
    if score < min_score:
        return
    severity = next(name for maximum, name in SEVERITY_BANDS if score <= maximum)
    incident = prior
    if incident is None:
        incident = SimIncident(subject=subject, created_at=now, last_event_at=now)
        incidents.append(incident)
    incident.breakdown, incident.score, incident.severity, incident.last_event_at = breakdown, score, severity, now


def _append(breakdown: list[dict], by_id: dict[str, dict], rule, fallback_event_id) -> None:
    item = by_id.get(rule.rule_id)
    if item is None:
        item = {"rule_id": rule.rule_id, "points": rule.points, "event_ids": []}
        breakdown.append(item)
        by_id[rule.rule_id] = item
    else:
        item["points"] = max(int(item["points"]), rule.points)
    for event_id in rule.event_ids or (str(fallback_event_id),):
        if event_id not in item["event_ids"]:
            item["event_ids"].append(event_id)
