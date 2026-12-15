from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.db.database import SessionLocal
from app.models.user import User
from app.services.onboarding import create_application, create_workspace


def main() -> None:
    db = SessionLocal()
    try:
        owner = db.query(User).order_by(User.created_at.asc()).first()
        if owner is None:
            raise RuntimeError("Create an owner user before running this seed script")
        workspace = create_workspace(db, owner_id=owner.id, name="Sentinel Seed Workspace", organization="Sentinel", is_synthetic=True)
        application, api_key = create_application(db, workspace_id=workspace.id, name="Sentinel Seed Application", environment="test")
        print(f"Workspace ID: {workspace.id}")
        print(f"Application ID: {application.id}")
        print(f"Application key (shown once): {api_key}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
