from fastapi import HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timezone

from app.models.incident import Incident
from app.repositories.application_repository import get_application


def create_manual_incident(db: Session, data) -> Incident:
    if not get_application(db, data.application_id):
        raise HTTPException(status_code=404, detail="Application not found")
    incident = Incident(
        application_id=data.application_id, title=data.title, attack_type=data.attack_type,
        severity=data.severity, risk_score=data.risk_score, status=data.status,
        attack_chain=data.incident_metadata.get("attack_chain"),
        evidence={**data.incident_metadata, **({"recommendation": data.recommendation} if data.recommendation else {})},
        ai_summary=data.description or "", risk_breakdown=[],
        resolution_reason="analyst" if data.status in {"resolved", "false_positive"} else None,
        resolved_at=datetime.now(timezone.utc) if data.status in {"resolved", "false_positive"} else None,
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return incident


def update_incident_status(db: Session, incident: Incident, status: str) -> Incident:
    incident.status = status
    if status in {"resolved", "false_positive"}:
        incident.resolution_reason = "analyst"
        incident.resolved_at = datetime.now(timezone.utc)
    else:
        incident.resolution_reason = None
        incident.resolved_at = None
    db.commit()
    db.refresh(incident)
    return incident
