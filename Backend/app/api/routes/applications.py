from uuid import UUID

from fastapi import APIRouter, HTTPException
from app.core.deps import Admin, Analyst, DbSession
from app.models.application import Application
from app.repositories.application_repository import event_metrics, get_application, list_applications as query_applications
from app.repositories.workspace_repository import get_workspace
from app.schemas.application import ApplicationCreate, ApplicationRead, ApplicationResponse
from app.services.onboarding import create_application, rotate_application_key, revoke_application_key

router = APIRouter(prefix="/v1/applications", tags=["Applications"])


def _read_application(db, app: Application) -> ApplicationRead:
    events_24h, last_event_at = event_metrics(db, app.id)
    return ApplicationRead(
        id=app.id, workspace_id=app.workspace_id, name=app.name, environment=app.environment,
        status=app.status, api_key_prefix=app.api_key_prefix, revoked_at=app.revoked_at,
        events_24h=events_24h, last_event_at=last_event_at,
    )


@router.post("", response_model=ApplicationResponse)
def create_application_legacy(data: ApplicationCreate, db: DbSession, _admin: Admin):
    if not get_workspace(db, data.workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")
    app, key = create_application(db, workspace_id=data.workspace_id, name=data.name, environment=data.environment)
    return ApplicationResponse(id=str(app.id), name=app.name, api_key=key, environment=app.environment, status=app.status)


@router.get("", response_model=list[ApplicationRead])
def list_applications(db: DbSession, _analyst: Analyst, workspace_id: UUID | None = None, application_id: UUID | None = None):
    return [_read_application(db, app) for app in query_applications(db, workspace_id, application_id)]


@router.get("/{application_id}", response_model=ApplicationRead)
def read_application(application_id: UUID, db: DbSession, _analyst: Analyst, workspace_id: UUID | None = None):
    app = get_application(db, application_id)
    if app and workspace_id and app.workspace_id != workspace_id:
        app = None
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    return _read_application(db, app)


@router.post("/{application_id}/rotate-key")
def rotate_key(application_id: UUID, db: DbSession, _admin: Admin, workspace_id: UUID | None = None):
    app = get_application(db, application_id)
    if app and workspace_id and app.workspace_id != workspace_id:
        app = None
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    return {"application_id": str(app.id), "api_key": rotate_application_key(db, app)}


@router.post("/{application_id}/revoke-key", response_model=ApplicationRead)
def revoke_key(application_id: UUID, db: DbSession, _admin: Admin, workspace_id: UUID | None = None):
    app = get_application(db, application_id)
    if app and workspace_id and app.workspace_id != workspace_id:
        app = None
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    revoke_application_key(db, app)
    return _read_application(db, app)
