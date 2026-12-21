from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.event import Event
from app.models.incident import Incident

IST = timedelta(hours=5, minutes=30)


def _utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def ist_hour_buckets(now_utc: datetime) -> list[datetime]:
    """Return 24 naive UTC instants corresponding to the last 24 IST hour boundaries ending with now's IST hour."""
    base_utc = now_utc.astimezone(timezone.utc).replace(tzinfo=None) if now_utc.tzinfo else now_utc
    now_ist = base_utc + IST
    current_ist_hour = now_ist.replace(minute=0, second=0, microsecond=0)
    first_ist_hour = current_ist_hour - timedelta(hours=23)
    first_utc_hour = first_ist_hour - IST
    return [first_utc_hour + timedelta(hours=index) for index in range(24)]


def overview_stats(db: Session, workspace_id: UUID | None = None, application_id: UUID | None = None) -> dict:
    now = _utc_now_naive()
    since_24h = now - timedelta(hours=24)
    buckets = ist_hour_buckets(now)
    first_bucket_start = buckets[0]

    event_query = db.query(Event).join(Application, Event.application_id == Application.id)
    incident_query = db.query(Incident).join(Application, Incident.application_id == Application.id)
    if workspace_id:
        event_query = event_query.filter(Application.workspace_id == workspace_id)
        incident_query = incident_query.filter(Application.workspace_id == workspace_id)
    if application_id:
        event_query = event_query.filter(Event.application_id == application_id)
        incident_query = incident_query.filter(Incident.application_id == application_id)

    grouped = (
        event_query.with_entities(func.date_trunc("hour", Event.created_at + IST), func.count(Event.id))
        .filter(Event.created_at >= first_bucket_start)
        .group_by(func.date_trunc("hour", Event.created_at + IST))
        .all()
    )
    event_counts = {
        (ist_hour.replace(tzinfo=None, minute=0, second=0, microsecond=0) - IST): int(count)
        for ist_hour, count in grouped
        if ist_hour
    }
    events_per_hour = [
        {"hour": bucket.replace(tzinfo=timezone.utc).isoformat(), "count": event_counts.get(bucket, 0)}
        for bucket in buckets
    ]
    severities = dict(incident_query.with_entities(Incident.severity, func.count(Incident.id)).group_by(Incident.severity).all())
    statuses = dict(incident_query.with_entities(Incident.status, func.count(Incident.id)).group_by(Incident.status).all())
    recent = incident_query.order_by(Incident.last_event_at.desc().nullslast(), Incident.created_at.desc()).limit(5).all()
    normalized_statuses = {key: statuses.get(key, 0) for key in ("open", "investigating", "resolved", "false_positive")}
    return {
        "events_total": event_query.count(),
        "events_24h": event_query.filter(Event.created_at >= since_24h).count(),
        "last_event_at": event_query.with_entities(func.max(Event.created_at)).scalar(),
        "events_per_hour": events_per_hour,
        "incidents_by_severity": {key: severities.get(key, 0) for key in ("LOW", "MEDIUM", "HIGH", "CRITICAL")},
        "incidents_by_status": normalized_statuses,
        "open_incidents": normalized_statuses["open"] + normalized_statuses["investigating"],
        "recent_incidents": recent,
    }
