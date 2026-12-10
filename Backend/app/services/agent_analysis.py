from uuid import UUID

from sqlalchemy.orm import Session

from app.models.incident import Incident
from app.repositories.event_repository import latest_for_application
from app.services.agent import analyze_events


def analyze_application(db: Session, application_id: UUID) -> dict:
    events = latest_for_application(db, application_id, 20)
    if not events:
        return {"events_analyzed": 0, "message": "No events available for analysis"}
    event_data = [{
        "id": str(event.id), "application_id": str(event.application_id), "event_type": event.event_type,
        "user_identifier": event.user_identifier, "ip_address": str(event.ip_address) if event.ip_address else None,
        "user_agent": event.user_agent, "device_name": event.device_name, "location": event.location,
        "risk_points": event.risk_points, "metadata": event.event_metadata, "created_at": str(event.created_at),
    } for event in events]
    try:
        result = analyze_events(event_data)
    except Exception:
        db.rollback()
        raise
    if not result.get("is_threat"):
        return {"events_analyzed": len(events), "analysis": result, "incident_created": False, "incident_id": None}
    incident = Incident(
        application_id=application_id,
        title=result.get("title", "Security Threat Detected"),
        attack_type=result.get("attack_type", "Unknown"),
        severity=result.get("severity", "MEDIUM"),
        risk_score=result.get("risk_score", 0),
        status="open",
        attack_chain={"events": [str(event.id) for event in events]},
        evidence={"events_analyzed": len(events), "source": "ai_agent", "event_ids": [str(event.id) for event in events]},
        ai_summary=result.get("description", result.get("summary", "AI detected a potential security threat.")),
        subject=events[0].user_identifier or (str(events[0].ip_address) if events[0].ip_address else None),
        risk_breakdown=[], last_event_at=events[0].created_at,
    )
    db.add(incident)
    db.flush()
    from app.models.incident_event import IncidentEvent
    db.add_all([IncidentEvent(incident_id=incident.id, event_id=event.id) for event in events])
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(incident)
    return {"events_analyzed": len(events), "analysis": result, "incident_created": True, "incident_id": str(incident.id)}
