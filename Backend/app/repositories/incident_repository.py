from uuid import UUID

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.event import Event
from app.models.incident import Incident
from app.models.incident_event import IncidentEvent


def get_incident(
    db: Session,
    incident_id: UUID,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
) -> Incident | None:
    query = db.query(Incident).filter(Incident.id == incident_id)
    if workspace_id is not None:
        query = query.join(Application, Incident.application_id == Application.id).filter(
            Application.workspace_id == workspace_id
        )
    if application_id is not None:
        query = query.filter(Incident.application_id == application_id)
    return query.first()


def list_incidents(db: Session, workspace_id: UUID | None = None, application_id: UUID | None = None, status: str | None = None, severity: str | None = None) -> list[Incident]:
    query = db.query(Incident).join(Application, Incident.application_id == Application.id)
    if workspace_id:
        query = query.filter(Application.workspace_id == workspace_id)
    if application_id:
        query = query.filter(Incident.application_id == application_id)
    if status:
        query = query.filter(Incident.status == status)
    if severity:
        query = query.filter(Incident.severity == severity.upper())
    return query.order_by(Incident.last_event_at.desc().nullslast(), Incident.created_at.desc()).all()


def linked_events(db: Session, incident_id: UUID) -> list[Event]:
    return db.query(Event).join(IncidentEvent, Event.id == IncidentEvent.event_id).filter(IncidentEvent.incident_id == incident_id).order_by(Event.created_at.asc()).all()
