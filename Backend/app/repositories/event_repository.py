from datetime import datetime
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.event import Event


def recent_for_application(db: Session, application_id: UUID, since: datetime | None = None) -> list[Event]:
    query = db.query(Event).filter(Event.application_id == application_id)
    if since is not None:
        query = query.filter(Event.created_at >= since)
    return query.order_by(Event.created_at.asc()).all()


def prior_user_events(db: Session, application_id: UUID, user_identifier: str, ip_address, before: datetime) -> list[Event]:
    query = (
        db.query(Event)
        .filter(
            Event.application_id == application_id,
            Event.user_identifier == user_identifier,
            Event.created_at < before,
        )
        .order_by(Event.created_at.asc())
    )
    first = query.first()
    if first is None or ip_address is None:
        return [first] if first is not None else []
    seen_ip = query.filter(Event.ip_address == ip_address).first()
    return [first] if seen_ip is None or seen_ip.id == first.id else [first, seen_ip]


def latest_for_application(db: Session, application_id: UUID, limit: int) -> list[Event]:
    return (
        db.query(Event)
        .filter(Event.application_id == application_id)
        .order_by(Event.created_at.desc())
        .limit(limit)
        .all()
    )


def add_event(db: Session, event: Event) -> Event:
    db.add(event)
    db.flush()
    return event
