from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.event import Event
from app.models.incident import Incident
from app.models.incident_event import IncidentEvent
from app.repositories.event_repository import add_event, prior_user_events, recent_for_application
from app.risk.engine import evaluate_event
from app.risk.rules import INCIDENT_SCORE_CAP, INCIDENT_WINDOW_MINUTES, SEVERITY_BANDS, WINDOW_TRIGGER_TYPES


def ingest_event(db: Session, event: Event) -> Event:
    try:
        now = datetime.utcnow()
        history = recent_for_application(db, event.application_id, now - timedelta(minutes=INCIDENT_WINDOW_MINUTES)) if event.event_type in WINDOW_TRIGGER_TYPES else []
        if event.event_type in {"LOGIN_SUCCESS", "PROFILE_UPDATE", "ROLE_CHANGE", "DATA_EXPORT"} and event.user_identifier:
            context = {str(item.id): item for item in history}
            for item in prior_user_events(db, event.application_id, event.user_identifier, event.ip_address, now):
                context[str(item.id)] = item
            history = list(context.values())
        add_event(db, event)
        fired = evaluate_event(event, history)
        event.risk_points = sum(rule.points for rule in fired if rule.rule_id.startswith("S"))
        if fired:
            _form_or_merge_incident(db, event, history, fired)
        db.commit()
        db.refresh(event)
        return event
    except Exception:
        db.rollback()
        raise


def _form_or_merge_incident(db: Session, event: Event, history: list[Event], fired: list) -> None:
    settings = get_settings()
    now = event.created_at
    ip_subject = str(event.ip_address) if event.ip_address else None
    keyed_subjects = [rule.subject_key for rule in fired if rule.rule_id.startswith("W") and rule.subject_key]
    subject = next((value for value in keyed_subjects if value == event.user_identifier), None)
    if subject is None:
        subject = next(iter(keyed_subjects), None)
    if subject is None:
        subject = event.user_identifier or ip_subject
    if not subject:
        return
    active_query = db.query(Incident).filter(
        Incident.application_id == event.application_id,
        Incident.status.in_(("open", "investigating")),
        Incident.last_event_at >= now - timedelta(minutes=INCIDENT_WINDOW_MINUTES),
    )
    prior = active_query.filter(Incident.subject == subject).order_by(Incident.last_event_at.desc()).first()
    if prior is None and event.user_identifier and ip_subject:
        prior = active_query.filter(Incident.subject == ip_subject).order_by(Incident.last_event_at.desc()).first()
        if prior is not None:
            prior.subject = event.user_identifier

    breakdown = list((prior.risk_breakdown if prior else None) or [])
    by_id = {item["rule_id"]: item for item in breakdown if isinstance(item, dict) and "rule_id" in item}
    for rule in fired:
        item = by_id.get(rule.rule_id)
        if item is None:
            item = {"rule_id": rule.rule_id, "points": rule.points, "event_ids": []}
            breakdown.append(item)
            by_id[rule.rule_id] = item
        else:
            # A tiered rule (W1/S8) can escalate while its incident is open.
            item["points"] = max(int(item.get("points", 0)), rule.points)
        for event_id in rule.event_ids or (str(event.id),):
            if event_id not in item["event_ids"]:
                item["event_ids"].append(event_id)
    score = min(INCIDENT_SCORE_CAP, sum(int(item.get("points", 0)) for item in breakdown))
    if score < settings.incident_min_score:
        return
    if prior is None:
        expired = db.query(Incident).filter(
            Incident.application_id == event.application_id,
            Incident.subject.in_([value for value in (subject, ip_subject) if value]),
            Incident.status.in_(("open", "investigating")),
            Incident.last_event_at < now - timedelta(minutes=INCIDENT_WINDOW_MINUTES),
        ).all()
        for old in expired:
            old.status = "resolved"
            old.resolved_at = datetime.now(timezone.utc)
    severity = next(name for maximum, name in SEVERITY_BANDS if score <= maximum)
    incident = prior or Incident(
        application_id=event.application_id,
        subject=subject,
        title=f"Security activity for {subject}",
        status="open",
        risk_score=score,
        severity=severity,
        ai_summary="",
        created_at=now,
    )
    incident.risk_breakdown = breakdown
    incident.risk_score = score
    incident.severity = severity
    incident.last_event_at = now
    incident.evidence = {"event_ids": sorted({event_id for item in breakdown for event_id in item["event_ids"]})}
    incident.attack_chain = {"events": incident.evidence["event_ids"]}
    if prior is None:
        db.add(incident)
        db.flush()
    for event_id in {event_id for item in breakdown for event_id in item["event_ids"]}:
        linked = next((entry for entry in history if str(entry.id) == event_id), None)
        if event_id == str(event.id):
            linked = event
        if linked is not None:
            exists = db.query(IncidentEvent).filter_by(incident_id=incident.id, event_id=linked.id).first()
            if not exists:
                db.add(IncidentEvent(incident_id=incident.id, event_id=linked.id))
