from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.ai.pipeline import STAGES, prepare_run, run_investigation, watermark_for
from app.core.deps import Analyst, DbSession
from app.models.agent_output import AgentOutput
from app.repositories.incident_repository import get_incident

router = APIRouter(prefix="/v1/incidents", tags=["Investigation"])


def _latest_runs(db: Session, incident_id: UUID) -> list[AgentOutput]:
    return db.query(AgentOutput).filter(AgentOutput.incident_id == incident_id).order_by(AgentOutput.started_at.desc()).all()


@router.post("/{incident_id}/investigate", status_code=status.HTTP_202_ACCEPTED)
def investigate(
    incident_id: UUID,
    background: BackgroundTasks,
    db: DbSession,
    _analyst: Analyst,
    force: bool = Query(False),
    workspace_id: UUID | None = None,
):
    incident = get_incident(db, incident_id, workspace_id=workspace_id)
    if incident is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    current_watermark = watermark_for(incident)
    rows = _latest_runs(db, incident_id)
    run_ids = list(dict.fromkeys(row.run_id for row in rows))
    for existing_run_id in run_ids:
        run_rows = [row for row in rows if row.run_id == existing_run_id]
        if run_rows and any(row.status == "running" for row in run_rows):
            return {"run_id": str(existing_run_id), "status": "running"}
    for existing_run_id in run_ids:
        run_rows = [row for row in rows if row.run_id == existing_run_id]
        if (
            run_rows
            and {row.stage for row in run_rows} == set(STAGES)
            and all(row.status == "succeeded" for row in run_rows)
            and run_rows[0].event_watermark == current_watermark
            and not force
        ):
            return {"run_id": str(existing_run_id), "status": "succeeded"}
    run_id = uuid4()
    should_run = prepare_run(db, incident, run_id, force)
    if should_run:
        background.add_task(run_investigation, run_id, incident_id)
        return {"run_id": str(run_id), "status": "running"}
    return {"run_id": str(run_id), "status": "succeeded"}


@router.get("/{incident_id}/investigation")
def get_investigation(
    incident_id: UUID,
    db: DbSession,
    _analyst: Analyst,
    workspace_id: UUID | None = None,
):
    if get_incident(db, incident_id, workspace_id=workspace_id) is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    rows = _latest_runs(db, incident_id)
    if not rows:
        return {"run_id": None, "stages": {stage: {"status": "not_started"} for stage in STAGES}, "recommendations": [], "mitre": []}
    run_id = rows[0].run_id
    stages = [row for row in rows if row.run_id == run_id]
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for row in stages:
        if row.status == "running" and row.started_at < now - timedelta(minutes=5):
            row.status = "failed"
            row.error = "Stage exceeded the 5 minute execution limit"
            row.finished_at = now
    if any(row.status == "failed" and row.finished_at == now for row in stages):
        db.commit()
    output = {row.stage: {"status": row.status, "output": row.output, "error": row.error, "model": row.model, "latency_ms": row.latency_ms, "usage": row.usage, "event_watermark": row.event_watermark} for row in stages}
    for stage in STAGES:
        output.setdefault(stage, {"status": "not_started"})
    stage_c = output.get("response_recommendation", {}).get("output") or {}
    stage_b = output.get("threat_investigation", {}).get("output") or {}
    return {"run_id": str(run_id), "stages": output, "recommendations": stage_c.get("recommendations", []), "mitre": stage_b.get("mitre", [])}
