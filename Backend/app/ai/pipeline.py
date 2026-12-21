from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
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

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
STAGES = ("log_analysis", "threat_investigation", "response_recommendation")
MAX_EVENTS_FOR_AI = 30
MAX_USER_AGENT_CHARS = 80


class OutputValidationError(ValueError):
    def __init__(self, message: str, response=None):
        super().__init__(message)
        self.response = response


def watermark_for(incident: Incident) -> datetime:
    return incident.last_event_at or incident.created_at or datetime.now(timezone.utc).replace(tzinfo=None)


def _json_object(text: str) -> dict:
    cleaned = text.strip()
    if cleaned.startswith("```") and cleaned.endswith("```"):
        lines = cleaned.splitlines()
        if len(lines) >= 2:
            cleaned = "\n".join(lines[1:-1]).strip()
    value = json.loads(cleaned)
    if not isinstance(value, dict):
        raise ValueError("Response must be a JSON object")
    return value


def _public_error(exc: Exception) -> str:
    if isinstance(exc, ProviderError):
        code = exc.status_code
        if code == 429:
            return "AI provider is rate limited. Retry in a minute."
        if code in (401, 403):
            return "AI provider rejected the configured credentials."
        if code == 400:
            return "AI provider rejected the request."
        if code is not None and 500 <= code < 600:
            return "AI provider is temporarily unavailable."
        return "AI provider is temporarily unavailable."
    if isinstance(exc, (OutputValidationError, ValidationError, json.JSONDecodeError)):
        return "The model returned output that failed validation."
    if isinstance(exc, ValueError):
        message = str(exc)
        if any(phrase in message for phrase in ("outside this incident", "MITRE technique outside", "rule that did not fire")):
            return message
    return "Investigation stage failed."


def _failure_category(exc: Exception) -> str:
    if isinstance(exc, ProviderError):
        return f"provider_{exc.status_code or 'error'}"
    if isinstance(exc, json.JSONDecodeError):
        return "invalid_json"
    if isinstance(exc, (OutputValidationError, ValidationError)):
        return "schema_validation"
    if isinstance(exc, ValueError):
        message = str(exc)
        if "outside this incident" in message:
            return "invalid_event_citation"
        if "MITRE technique outside" in message:
            return "invalid_mitre_citation"
        if "rule that did not fire" in message:
            return "invalid_rule_citation"
        return "value_error"
    return type(exc).__name__


def _validate_with_repair(
    schema: type[T],
    prompt: str,
    system: str,
    *,
    run_id: uuid.UUID | None = None,
    stage: str | None = None,
) -> tuple[T, object, bool]:
    response = complete(system, prompt)
    try:
        parsed = schema.model_validate(_json_object(response.text))
        logger.info(
            "AI stage validated run_id=%s stage=%s model=%s attempt=1 validated=true repaired=false latency_ms=%s",
            run_id, stage, response.model, response.latency_ms,
        )
        return parsed, response, False
    except (ValueError, ValidationError, json.JSONDecodeError) as first_error:
        logger.warning(
            "AI output validation failed run_id=%s stage=%s model=%s attempt=1 validated=false repaired=false category=%s error=%s",
            run_id, stage, response.model, _failure_category(first_error), str(first_error)[:400],
        )
        try:
            repaired = complete(system, repair_prompt(prompt, str(first_error), response.text))
        except ProviderError as provider_exc:
            provider_exc.response = response
            raise
        except Exception as exc:
            logger.warning(
                "AI repair request failed run_id=%s stage=%s category=%s",
                run_id, stage, _failure_category(exc),
            )
            raise OutputValidationError(str(exc), response) from None
        try:
            parsed = schema.model_validate(_json_object(repaired.text))
            logger.info(
                "AI stage validated run_id=%s stage=%s model=%s attempt=2 validated=true repaired=true latency_ms=%s",
                run_id, stage, repaired.model, repaired.latency_ms,
            )
            return parsed, repaired, True
        except (ValueError, ValidationError, json.JSONDecodeError) as second_error:
            logger.warning(
                "AI repaired output failed validation run_id=%s stage=%s model=%s attempt=2 validated=false repaired=true category=%s error=%s",
                run_id, stage, repaired.model, _failure_category(second_error), str(second_error)[:400],
            )
            raise OutputValidationError(str(second_error), repaired) from None


def _data_event(event) -> dict:
    raw = {
        "id": str(event.id),
        "event_type": event.event_type,
        "user_identifier": event.user_identifier,
        "ip_address": str(event.ip_address) if event.ip_address is not None else None,
        "user_agent": event.user_agent[:MAX_USER_AGENT_CHARS] if isinstance(event.user_agent, str) and event.user_agent else None,
        "device_name": event.device_name,
        "location": event.location,
        "metadata": event.event_metadata if isinstance(event.event_metadata, dict) and event.event_metadata else None,
        "created_at": event.created_at.isoformat() if event.created_at else None,
    }
    return {key: value for key, value in raw.items() if value is not None and value != "" and value != {} and value != []}


def _begin_stage(db: Session, incident: Incident, run_id: uuid.UUID, stage: str, watermark: datetime) -> AgentOutput:
    row = AgentOutput(
        incident_id=incident.id,
        run_id=run_id,
        stage=stage,
        status="running",
        event_watermark=watermark,
        started_at=datetime.now(timezone.utc).replace(tzinfo=None),
    )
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


def prepare_run(db: Session, incident: Incident, run_id: uuid.UUID, force: bool) -> bool:
    """Prepare a new investigation run, copying consecutive succeeded stages with matching watermark.

    Returns True if execution should continue, False if all stages were reused.
    """
    watermark = watermark_for(incident)
    reused: list[AgentOutput] = []

    if not force:
        latest_rows = (
            db.query(AgentOutput)
            .filter(AgentOutput.incident_id == incident.id)
            .order_by(AgentOutput.started_at.desc())
            .all()
        )
        if latest_rows:
            latest_run_id = latest_rows[0].run_id
            by_stage = {row.stage: row for row in latest_rows if row.run_id == latest_run_id}
            for stage in STAGES:
                candidate = by_stage.get(stage)
                if candidate is not None and candidate.status == "succeeded" and candidate.event_watermark == watermark:
                    reused.append(candidate)
                else:
                    break

    for src in reused:
        db.add(
            AgentOutput(
                incident_id=incident.id,
                run_id=run_id,
                stage=src.stage,
                status="succeeded",
                output=src.output,
                error=None,
                model=src.model,
                latency_ms=src.latency_ms,
                usage=src.usage,
                event_watermark=src.event_watermark,
                started_at=src.started_at,
                finished_at=src.finished_at,
            )
        )

    if len(reused) == len(STAGES):
        db.commit()
        return False

    next_stage = STAGES[len(reused)]
    db.add(
        AgentOutput(
            incident_id=incident.id,
            run_id=run_id,
            stage=next_stage,
            status="running",
            event_watermark=watermark,
            started_at=datetime.now(timezone.utc).replace(tzinfo=None),
        )
    )
    db.commit()
    return True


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
        events = [_data_event(event) for event in linked[:MAX_EVENTS_FOR_AI]]
        valid_ids = {item["id"] for item in events}
        watermark = watermark_for(incident)
        base = {"events": events, "fired_rules": rules, "risk_score": incident.risk_score, "severity": incident.severity}
        prev: dict | None = None
        stage_b_narrative: str | None = None
        pipeline_succeeded = True
        for stage, schema in zip(STAGES, (StageAOutput, StageBOutput, StageCOutput)):
            existing = (
                db.query(AgentOutput)
                .filter(AgentOutput.run_id == run_id, AgentOutput.stage == stage)
                .first()
            )
            if existing is not None and existing.status == "succeeded":
                prev = existing.output if isinstance(existing.output, dict) else None
                if stage == "threat_investigation" and isinstance(existing.output, dict):
                    stage_b_narrative = existing.output.get("narrative")
                continue
            row = existing if (existing is not None and existing.status == "running") else _begin_stage(db, incident, run_id, stage, watermark)
            response = None
            try:
                payload = base if prev is None else {"previous_stage": prev, "fired_rules": rules}
                if stage == "threat_investigation":
                    payload["candidate_ids"] = candidates(rule_ids)
                output, response, repaired = _validate_with_repair(
                    schema, stage_prompt(stage, payload), SYSTEM_PROMPT, run_id=run_id, stage=stage
                )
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
                logger.info(
                    "AI stage persisted run_id=%s stage=%s model=%s validated=true repaired=%s latency_ms=%s persisted=succeeded",
                    run_id, stage, getattr(response, "model", None), repaired, getattr(response, "latency_ms", None),
                )
                if stage == "threat_investigation":
                    stage_b_narrative = data["narrative"]
            except Exception as exc:
                response = getattr(exc, "response", None) or response
                logger.error(
                    "AI stage failed run_id=%s stage=%s model=%s category=%s latency_ms=%s persisted=failed detail=%s",
                    run_id,
                    stage,
                    getattr(response, "model", None) or getattr(exc, "model", None),
                    _failure_category(exc),
                    getattr(response, "latency_ms", None) or getattr(exc, "latency_ms", None),
                    str(exc)[:500],
                )
                _finish_stage(db, row, "failed", error=_public_error(exc), response=response)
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
