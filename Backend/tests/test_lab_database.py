"""Detection Lab against a real PostgreSQL: the simulator must agree with the real ingestion path,
and no lab endpoint may write anything."""
from datetime import datetime, timedelta
from urllib.parse import urlparse
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings

TEST_DATABASE_URL = get_settings().test_database_url
if not TEST_DATABASE_URL:
    pytest.skip("Database integration tests skipped: set TEST_DATABASE_URL to a disposable PostgreSQL database.", allow_module_level=True)
if (urlparse(TEST_DATABASE_URL).hostname or "").endswith("neon.tech"):
    pytest.skip("Database integration tests never run against Neon; use a disposable local PostgreSQL database.", allow_module_level=True)
if not TEST_DATABASE_URL.startswith(("postgresql://", "postgresql+psycopg2://")):
    pytest.skip("Database integration tests require PostgreSQL because the schema uses INET and JSONB.", allow_module_level=True)

from app.core.config import Settings
from app.db.database import Base, get_db
from app.lab.scenarios import SCENARIOS, build_events
from app.lab.simulator import simulate
from app.main import app
from app.models.agent_output import AgentOutput
from app.models.application import Application
from app.models.event import Event
from app.models.incident import Incident
from app.models.incident_event import IncidentEvent
from app.models.user import User
from app.models.workspace import Workspace
from app.services.event_ingestion import ingest_event
from app.services.onboarding import create_application

ANALYST = {"Authorization": "Bearer test-analyst"}


@pytest.fixture(scope="module")
def test_engine():
    admin_engine = create_engine(TEST_DATABASE_URL)
    schema = f"sentinel_lab_{uuid4().hex}"
    with admin_engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    engine = create_engine(TEST_DATABASE_URL, connect_args={"options": f"-c search_path={schema}"})
    try:
        Base.metadata.create_all(engine)
        yield engine
    finally:
        engine.dispose()
        with admin_engine.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin_engine.dispose()


@pytest.fixture
def db(test_engine):
    session = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture
def client(db):
    settings = Settings(database_url=TEST_DATABASE_URL, analyst_api_token="test-analyst", admin_api_token="test-admin")
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_settings, None)


def _application(db, name: str) -> Application:
    user = User(full_name="Lab Owner", email=f"{uuid4()}@example.test", password_hash="not-a-real-password")
    db.add(user)
    db.flush()
    workspace = Workspace(owner_id=user.id, name=f"Lab {name}", organization=None, is_synthetic=True)
    db.add(workspace)
    db.flush()
    application, _key = create_application(db, workspace_id=workspace.id, name=name, environment="test")
    return application


def _ingest_through_the_real_path(db, scenario) -> Application:
    """Feed a scenario through app.services.event_ingestion, the code production uses."""
    application = _application(db, scenario.id)
    # The real path asks "what happened in the last 60 minutes", so anchor the scenario just inside that window.
    base = (datetime.utcnow() - timedelta(minutes=58)).replace(tzinfo=None)
    from datetime import timezone

    for event in build_events(scenario, base.replace(tzinfo=timezone.utc)):
        ingest_event(db, Event(
            application_id=application.id, event_type=event["event_type"], user_identifier=event["user_identifier"],
            ip_address=event["ip_address"], event_metadata=event["event_metadata"], created_at=event["created_at"].replace(tzinfo=None),
        ))
    return application, base


@pytest.mark.parametrize("scenario", SCENARIOS, ids=[s.id for s in SCENARIOS])
def test_simulator_agrees_with_real_ingestion(db, scenario):
    from datetime import timezone

    application, base = _ingest_through_the_real_path(db, scenario)
    real_incidents = db.query(Incident).filter(Incident.application_id == application.id).all()
    simulated = simulate(build_events(scenario, base.replace(tzinfo=timezone.utc)), None, 40)

    assert simulated.detected == bool(real_incidents)
    if real_incidents:
        real = max(real_incidents, key=lambda incident: incident.risk_score)
        top = simulated.top
        assert (top.score, top.severity) == (real.risk_score, real.severity)
        assert {i["rule_id"]: i["points"] for i in top.breakdown} == {i["rule_id"]: i["points"] for i in real.risk_breakdown}
    real_points = [row.risk_points for row in db.query(Event).filter(Event.application_id == application.id).order_by(Event.created_at.asc())]
    assert [event.risk_points for event in simulated.events] == real_points


def _counts(db):
    return tuple(db.query(model).count() for model in (Event, Incident, IncidentEvent, AgentOutput, Application, Workspace))


def test_lab_endpoints_never_write_and_replay_reproduces_a_stored_incident(client, db):
    scenario = next(s for s in SCENARIOS if s.id == "account_takeover")
    application, _base = _ingest_through_the_real_path(db, scenario)
    incident = db.query(Incident).filter(Incident.application_id == application.id).one()
    db.expire_all()
    before = _counts(db)

    assert client.get("/v1/lab/catalog", headers=ANALYST).status_code == 200
    assert client.post("/v1/lab/simulate", json={"overrides": {"rules": {"W3": {"points": 5}}}}, headers=ANALYST).status_code == 200
    assert client.get("/v1/lab/ablation", headers=ANALYST).status_code == 200
    plain = client.post(f"/v1/lab/incidents/{incident.id}/replay", json={}, headers=ANALYST)
    tuned = client.post(f"/v1/lab/incidents/{incident.id}/replay", json={"overrides": {"disabled_rules": ["W3"]}}, headers=ANALYST)

    db.expire_all()
    assert _counts(db) == before
    assert plain.status_code == 200 and plain.json()["baseline_matches_stored"] is True
    assert plain.json()["modified"] is None
    assert plain.json()["incident"]["stored_score"] == incident.risk_score
    assert tuned.json()["modified"]["score"] < tuned.json()["baseline"]["score"]


def test_replay_needs_a_real_incident_and_the_analyst_token(client):
    assert client.post(f"/v1/lab/incidents/{uuid4()}/replay", json={}, headers=ANALYST).status_code == 404
    assert client.post(f"/v1/lab/incidents/{uuid4()}/replay", json={}).status_code == 401


def test_replay_is_scoped_to_the_requested_workspace(client, db):
    scenario = next(s for s in SCENARIOS if s.id == "brute_force")
    application, _base = _ingest_through_the_real_path(db, scenario)
    incident = db.query(Incident).filter(Incident.application_id == application.id).one()
    workspace_id = application.workspace_id
    assert client.post(f"/v1/lab/incidents/{incident.id}/replay?workspace_id={workspace_id}", json={}, headers=ANALYST).status_code == 200
    assert client.post(f"/v1/lab/incidents/{incident.id}/replay?workspace_id={uuid4()}", json={}, headers=ANALYST).status_code == 404
