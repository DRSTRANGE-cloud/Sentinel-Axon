from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict

from app.core.config import Settings, get_settings
from app.core.deps import Analyst, DbSession
from app.lab.analysis import ablation, compare, rule_impact, run_library, select, serialize
from app.lab.catalog import LabOverrides, build_config, describe_rules
from app.lab.scenarios import SCENARIOS
from app.lab.simulator import simulate
from app.repositories.incident_repository import get_incident, linked_events
from app.risk.rules import DEFAULT_CONFIG

router = APIRouter(prefix="/v1/lab", tags=["Detection Lab"])

MAX_REPLAY_EVENTS = 300


class SimulateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    overrides: LabOverrides | None = None
    scenario_ids: list[str] | None = None


class ImpactRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    overrides: LabOverrides | None = None


class ReplayRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    overrides: LabOverrides | None = None


@router.get("/catalog")
def catalog(_analyst: Analyst, settings: Annotated[Settings, Depends(get_settings)]):
    return {
        **describe_rules(settings.incident_min_score, settings.cod_high_value_threshold),
        "scenarios": [
            {"id": s.id, "name": s.name, "description": s.description, "label": s.label, "known_limitation": s.known_limitation}
            for s in SCENARIOS
        ],
    }


@router.post("/simulate")
def simulate_scenarios(body: SimulateRequest, _analyst: Analyst, settings: Annotated[Settings, Depends(get_settings)]):
    try:
        select(body.scenario_ids)
    except KeyError as error:
        raise HTTPException(status_code=422, detail=f"Unknown scenario '{error.args[0]}'") from error
    baseline = run_library(DEFAULT_CONFIG, settings.incident_min_score, body.scenario_ids)
    if body.overrides is None or body.overrides.is_empty():
        return {"baseline": baseline, "modified": None, "changes": []}
    modified = run_library(build_config(body.overrides), settings.incident_min_score, body.scenario_ids)
    return {"baseline": baseline, "modified": modified, "changes": compare(baseline, modified)}


@router.get("/ablation")
def rule_ablation(_analyst: Analyst, settings: Annotated[Settings, Depends(get_settings)]):
    return {"rows": ablation(settings.incident_min_score)}


@router.post("/impact")
def lab_rule_impact(body: ImpactRequest, _analyst: Analyst, settings: Annotated[Settings, Depends(get_settings)]):
    config = DEFAULT_CONFIG if (body.overrides is None or body.overrides.is_empty()) else build_config(body.overrides)
    return {"rows": rule_impact(config, settings.incident_min_score)}


@router.post("/incidents/{incident_id}/replay")
def replay_incident(incident_id: UUID, body: ReplayRequest, db: DbSession, _analyst: Analyst, settings: Annotated[Settings, Depends(get_settings)], workspace_id: UUID | None = None):
    """Re-run a stored incident's own evidence under changed rules. Read-only: nothing is written."""
    incident = get_incident(db, incident_id, workspace_id=workspace_id)
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    rows = linked_events(db, incident.id)
    if len(rows) > MAX_REPLAY_EVENTS:
        raise HTTPException(status_code=422, detail=f"Incident has more than {MAX_REPLAY_EVENTS} events; replay is limited to smaller incidents")
    events = [
        {
            "id": str(row.id), "event_type": row.event_type, "user_identifier": row.user_identifier,
            "ip_address": str(row.ip_address) if row.ip_address else None, "created_at": row.created_at,
            "event_metadata": row.event_metadata or {},
        }
        for row in rows
    ]
    base_result = simulate(events, DEFAULT_CONFIG, settings.incident_min_score)
    modified_result = base_result
    if body.overrides is not None and not body.overrides.is_empty():
        modified_result = simulate(events, build_config(body.overrides), settings.incident_min_score)
    if not base_result.events:
        raise HTTPException(status_code=422, detail="Incident has no linked events to replay")
    start = base_result.events[0].created_at
    baseline, modified = serialize(base_result, start), serialize(modified_result, start)
    return {
        "incident": {
            "id": str(incident.id), "subject": incident.subject, "stored_score": incident.risk_score,
            "stored_severity": incident.severity, "event_count": len(events),
        },
        "baseline": baseline,
        "modified": modified if modified_result is not base_result else None,
        "baseline_matches_stored": baseline["score"] == incident.risk_score,
        "note": "Replay uses only the events linked to this incident. Activity outside it is not included, so a mismatch with the stored score is possible.",
    }
