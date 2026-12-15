from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.event import Event
from app.models.incident import Incident


def overview_stats(db: Session, workspace_id: UUID | None = None, application_id: UUID | None = None) -> dict:
    now = datetime.utcnow()
    since = now - timedelta(hours=24)
    event_query = db.query(Event).join(Application, Event.application_id == Application.id)
    incident_query = db.query(Incident).join(Application, Incident.application_id == Application.id)
    if workspace_id:
        event_query = event_query.filter(Application.workspace_id == workspace_id)
        incident_query = incident_query.filter(Application.workspace_id == workspace_id)
    if application_id:
        event_query = event_query.filter(Event.application_id == application_id)
        incident_query = incident_query.filter(Incident.application_id == application_id)

    grouped = (
        event_query.with_entities(func.date_trunc("hour", Event.created_at), func.count(Event.id))
        .filter(Event.created_at >= since)
        .group_by(func.date_trunc("hour", Event.created_at))
        .all()
    )
    event_counts = {hour.replace(minute=0, second=0, microsecond=0): count for hour, count in grouped if hour}
    first_hour = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=23)
    events_per_hour = [
        {"hour": (first_hour + timedelta(hours=index)).isoformat(), "count": event_counts.get(first_hour + timedelta(hours=index), 0)}
        for index in range(24)
    ]
    severities = dict(incident_query.with_entities(Incident.severity, func.count(Incident.id)).group_by(Incident.severity).all())
    statuses = dict(incident_query.with_entities(Incident.status, func.count(Incident.id)).group_by(Incident.status).all())
    recent = incident_query.order_by(Incident.last_event_at.desc().nullslast(), Incident.created_at.desc()).limit(5).all()
    normalized_statuses = {key: statuses.get(key, 0) for key in ("open", "investigating", "resolved", "false_positive")}
    return {
        "events_total": event_query.count(),
        "events_24h": event_query.filter(Event.created_at >= since).count(),
        "last_event_at": event_query.with_entities(func.max(Event.created_at)).scalar(),
        "events_per_hour": events_per_hour,
        "incidents_by_severity": {key: severities.get(key, 0) for key in ("LOW", "MEDIUM", "HIGH", "CRITICAL")},
        "incidents_by_status": normalized_statuses,
        "open_incidents": normalized_statuses["open"] + normalized_statuses["investigating"],
        "recent_incidents": recent,
    }
