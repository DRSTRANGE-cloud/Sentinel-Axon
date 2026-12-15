from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import TypeVar

from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.ai.mitre import candidates, validate_selection
from app.ai.prompts import SYSTEM_PROMPT, repair_prompt, stage_prompt
from app.ai.provider import ProviderError, complete
from app.ai.schemas import StageAOutput, StageBOutput, StageCOutput
from app.db.database import SessionLocal
from app.models.agent_output import AgentOutput
from app.models.incident import Incident
from app.repositories.incident_repository import linked_events

T = TypeVar("T", bound=BaseModel)
STAGES = ("log_analysis", "threat_investigation", "response_recommendation")


class OutputValidationError(ValueError):
    def __init__(self, message: str, response=None):
        super().__init__(message)
        self.response = response


def _json_object(text: str) -> dict:
    value = json.loads(text)
    if not isinstance(value, dict):
        raise ValueError("Response must be a JSON object")
    return value


def _validate_with_repair(schema: type[T], prompt: str, system: str) -> tuple[T, object]:
    response = complete(system, prompt)
    try:
        parsed = schema.model_validate(_json_object(response.text))
        return parsed, response
    except (ValueError, ValidationError, json.JSONDecodeError) as first_error:
        try:
            repaired = complete(system, repair_prompt(prompt, str(first_error), response.text))
        except Exception as exc:
            raise OutputValidationError(str(exc), response) from None
        try:
            parsed = schema.model_validate(_json_object(repaired.text))
            return parsed, repaired
        except (ValueError, ValidationError, json.JSONDecodeError) as second_error:
            raise OutputValidationError(str(second_error), repaired) from None


def _data_event(event) -> dict:
    return {
        "id": str(event.id), "event_type": event.event_type,
        "user_identifier": event.user_identifier,
        "ip_address": str(event.ip_address) if event.ip_address is not None else None,
        "user_agent": event.user_agent, "device_name": event.device_name,
        "location": event.location, "metadata": event.event_metadata or {},
        "created_at": event.created_at.isoformat() if event.created_at else None,
    }


def _begin_stage(db: Session, incident: Incident, run_id: uuid.UUID, stage: str, watermark: datetime) -> AgentOutput:
    row = AgentOutput(incident_id=incident.id, run_id=run_id, stage=stage, status="running", event_watermark=watermark, started_at=datetime.now(timezone.utc).replace(tzinfo=None))
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _finish_stage(db: Session, row: AgentOutput, status: str, output: dict | None = None, error: str | None = None, response=None) -> None:
    row.status = status
    row.output = output
    row.error = error
    row.finished_at = datetime.now(timezone.utc).replace(tzinfo=None)
    if response:
        row.model = response.model
        row.latency_ms = response.latency_ms
        row.usage = response.usage
    db.commit()


def run_investigation(run_id: uuid.UUID, incident_id: uuid.UUID) -> None:
    db = SessionLocal()
    try:
        incident = db.query(Incident).filter(Incident.id == incident_id).first()
        if incident is None:
            return
        rules = list(incident.risk_breakdown or [])
        rule_ids = [str(item.get("rule_id")) for item in rules if isinstance(item, dict) and item.get("rule_id")]
        cited_ids = {str(event_id) for item in rules if isinstance(item, dict) for event_id in item.get("event_ids", [])}
        linked = linked_events(db, incident.id)
        linked.sort(key=lambda event: (str(event.id) in cited_ids, event.created_at or datetime.min), reverse=True)
        events = [_data_event(event) for event in linked[:100]]
        valid_ids = {item["id"] for item in events}
        watermark = incident.last_event_at or incident.created_at or datetime.now(timezone.utc).replace(tzinfo=None)
        base = {"events": events, "fired_rules": rules, "risk_score": incident.risk_score, "severity": incident.severity}
        prev: dict | None = None
        stage_b_narrative: str | None = None
        pipeline_succeeded = True
        for stage, schema in zip(STAGES, (StageAOutput, StageBOutput, StageCOutput)):
            row = _begin_stage(db, incident, run_id, stage, watermark)
            try:
                payload = base if prev is None else {"previous_stage": prev, "fired_rules": rules}
                if stage == "threat_investigation":
                    payload["candidate_ids"] = candidates(rule_ids)
                response = None
                try:
                    output, response = _validate_with_repair(schema, stage_prompt(stage, payload), SYSTEM_PROMPT)
                except Exception:
                    raise
                data = output.model_dump()
                if stage == "log_analysis":
                    for signal in data["signals"]:
                        if any(event_id not in valid_ids for event_id in signal["event_ids"]):
                            raise ValueError("Model cited an event outside this incident")
                elif stage == "threat_investigation":
                    data["mitre"] = validate_selection(data["mitre"], rule_ids)
                else:
                    fired = set(rule_ids)
                    for recommendation in data["recommendations"]:
                        if any(rule_id not in fired for rule_id in recommendation["related_rule_ids"]):
                            raise ValueError("Model cited a rule that did not fire")
                        recommendation["executed"] = False
                prev = data
                _finish_stage(db, row, "succeeded", output=data, response=response)
                if stage == "threat_investigation":
                    stage_b_narrative = data["narrative"]
            except Exception as exc:
                response = getattr(exc, "response", None) or response
                message = str(exc)[:300] or "Invalid provider output"
                _finish_stage(db, row, "failed", error=message, response=response)
                if response is None and hasattr(exc, "latency_ms"):
                    row.model = getattr(exc, "model", None)
                    row.latency_ms = getattr(exc, "latency_ms", None)
                    row.usage = getattr(exc, "usage", {})
                    db.commit()
                pipeline_succeeded = False
                break
        if pipeline_succeeded and stage_b_narrative is not None:
            incident.ai_summary = stage_b_narrative
            db.commit()
    finally:
        db.close()
