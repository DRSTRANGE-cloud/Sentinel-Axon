from uuid import UUID

from fastapi import APIRouter, HTTPException

from app.core.deps import Admin, Analyst, DbSession
from app.repositories.workspace_repository import list_workspaces as query_workspaces
from app.repositories.user_repository import user_exists
from app.schemas.application import ApplicationCreate, ApplicationResponse, WorkspaceApplicationCreate, WorkspaceCreate, WorkspaceRead
from app.services.onboarding import create_application, create_workspace

router = APIRouter(prefix="/v1", tags=["Workspaces"])


@router.post("/workspaces", response_model=WorkspaceRead)
def add_workspace(data: WorkspaceCreate, db: DbSession, _admin: Admin):
    if not user_exists(db, data.owner_id):
        raise HTTPException(status_code=404, detail="Workspace owner not found")
    return create_workspace(db, owner_id=data.owner_id, name=data.name, organization=data.organization, is_synthetic=data.is_synthetic)


@router.get("/workspaces", response_model=list[WorkspaceRead])
def list_workspaces(db: DbSession, _analyst: Analyst, workspace_id: UUID | None = None, application_id: UUID | None = None):
    return query_workspaces(db, workspace_id, application_id)


@router.post("/workspaces/{workspace_id}/applications", response_model=ApplicationResponse)
def add_application(workspace_id: UUID, data: WorkspaceApplicationCreate, db: DbSession, _admin: Admin):
    from app.repositories.workspace_repository import get_workspace
    workspace = get_workspace(db, workspace_id)
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")
    app, key = create_application(db, workspace_id=workspace.id, name=data.name, environment=data.environment)
    return ApplicationResponse(id=str(app.id), name=app.name, api_key=key, environment=app.environment, status=app.status)
