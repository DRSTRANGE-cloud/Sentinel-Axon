from uuid import UUID

from fastapi import APIRouter, HTTPException, Response

from app.core.deps import Admin, Analyst, DbSession
from app.models.incident import Incident
from app.repositories.incident_repository import get_incident as query_incident, linked_events, list_incidents
from app.schemas.incident import IncidentCreate, IncidentDetail, IncidentListResponse, IncidentResponse, IncidentStatusUpdate
from app.services.incident_report import build_incident_report_pdf
from app.services.incidents import create_manual_incident, update_incident_status

router = APIRouter(prefix="/v1/incidents", tags=["Incidents"])


@router.post("", response_model=IncidentResponse, status_code=201)
def create_incident(incident_data: IncidentCreate, db: DbSession, _admin: Admin):
    return create_manual_incident(db, incident_data)


@router.get("", response_model=IncidentListResponse)
def get_incidents(db: DbSession, _analyst: Analyst, workspace_id: UUID | None = None, application_id: UUID | None = None, status: str | None = None, severity: str | None = None):
    rows = list_incidents(db, workspace_id, application_id, status, severity)
    return {"incidents": rows, "total": len(rows)}


@router.get("/{incident_id}", response_model=IncidentDetail)
def get_incident(
    incident_id: UUID,
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
    application_id: UUID | None = None,
):
    incident = query_incident(db, incident_id, workspace_id=workspace_id, application_id=application_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    events = linked_events(db, incident.id)
    return {**IncidentResponse.model_validate(incident).model_dump(), "linked_events": events}


@router.patch("/{incident_id}", response_model=IncidentResponse)
def patch_incident_status(
    incident_id: UUID,
    payload: IncidentStatusUpdate,
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
):
    incident = query_incident(db, incident_id, workspace_id=workspace_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return update_incident_status(db, incident, payload.status)


@router.post("/{incident_id}/report")
def generate_incident_report(
    incident_id: UUID,
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
):
    incident = query_incident(db, incident_id, workspace_id=workspace_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return Response(content=build_incident_report_pdf(db, incident), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="sentinel-incident-{incident.id}.pdf"'})
