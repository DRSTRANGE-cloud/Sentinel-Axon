from uuid import UUID

from fastapi import APIRouter

from app.core.deps import Analyst, DbSession
from app.repositories.stats_repository import overview_stats

router = APIRouter(prefix="/v1/stats", tags=["Statistics"])


@router.get("/overview")
def get_overview(db: DbSession, _analyst: Analyst, workspace_id: UUID | None = None, application_id: UUID | None = None):
    return overview_stats(db, workspace_id, application_id)
