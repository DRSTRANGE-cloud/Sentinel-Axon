from fastapi import APIRouter

from app.core.deps import Analyst

router = APIRouter(prefix="/v1/auth", tags=["Authentication"])


@router.get("/check")
def check_analyst_access(_analyst: Analyst):
    return {"authorized": True, "tier": "analyst"}
