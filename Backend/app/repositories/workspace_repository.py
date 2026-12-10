from uuid import UUID

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.workspace import Workspace


def get_workspace(db: Session, workspace_id: UUID) -> Workspace | None:
    return db.query(Workspace).filter(Workspace.id == workspace_id).first()


def list_workspaces(db: Session, workspace_id: UUID | None = None, application_id: UUID | None = None) -> list[Workspace]:
    query = db.query(Workspace)
    if workspace_id:
        query = query.filter(Workspace.id == workspace_id)
    if application_id:
        query = query.join(Application, Application.workspace_id == Workspace.id).filter(Application.id == application_id)
    return query.order_by(Workspace.created_at.desc()).all()
