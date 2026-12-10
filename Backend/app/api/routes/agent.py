from uuid import UUID

from fastapi import APIRouter

from app.core.deps import Analyst, DbSession
from app.services.agent_analysis import analyze_application

router = APIRouter(prefix="/v1/agent", tags=["Agent"])


@router.post("/analyze")
def analyze_recent_events(application_id: UUID, db: DbSession, _analyst: Analyst):
    return analyze_application(db, application_id)
