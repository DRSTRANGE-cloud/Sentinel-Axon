from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.event import Event


def get_application(db: Session, application_id: UUID) -> Application | None:
    return db.query(Application).filter(Application.id == application_id).first()


def list_applications(db: Session, workspace_id: UUID | None = None, application_id: UUID | None = None) -> list[Application]:
    query = db.query(Application)
    if workspace_id:
        query = query.filter(Application.workspace_id == workspace_id)
    if application_id:
        query = query.filter(Application.id == application_id)
    return query.order_by(Application.created_at.desc()).all()


def event_metrics(db: Session, application_id: UUID) -> tuple[int, datetime | None]:
    events_24h = db.query(func.count(Event.id)).filter(Event.application_id == application_id, Event.created_at >= datetime.utcnow() - timedelta(hours=24)).scalar() or 0
    latest = db.query(func.max(Event.created_at)).filter(Event.application_id == application_id).scalar()
    return int(events_24h), latest
