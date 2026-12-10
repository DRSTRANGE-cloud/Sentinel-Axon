from sqlalchemy.orm import Session

from app.core.security import generate_api_key, hash_api_key
from app.models.application import Application
from app.models.workspace import Workspace


def create_workspace(db: Session, *, owner_id, name: str, organization: str | None, is_synthetic: bool) -> Workspace:
    workspace = Workspace(owner_id=owner_id, name=name, organization=organization, is_synthetic=is_synthetic)
    db.add(workspace)
    db.commit()
    db.refresh(workspace)
    return workspace


def create_application(db: Session, *, workspace_id, name: str, environment: str) -> tuple[Application, str]:
    key = generate_api_key()
    application = Application(
        workspace_id=workspace_id,
        name=name,
        api_key=None,
        api_key_hash=hash_api_key(key),
        api_key_prefix=key[:8],
        environment=environment,
        status="active",
    )
    db.add(application)
    db.commit()
    db.refresh(application)
    return application, key


def rotate_application_key(db: Session, application: Application) -> str:
    key = generate_api_key()
    application.api_key = None
    application.api_key_hash = hash_api_key(key)
    application.api_key_prefix = key[:8]
    application.revoked_at = None
    db.commit()
    return key


def revoke_application_key(db: Session, application: Application) -> None:
    from datetime import datetime, timezone

    application.revoked_at = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()
