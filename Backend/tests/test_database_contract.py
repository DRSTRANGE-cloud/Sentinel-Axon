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
from app.main import app
from app.models.application import Application
from app.models.event import Event
from app.models.incident import Incident
from app.models.incident_event import IncidentEvent
from app.models.user import User
from app.models.workspace import Workspace
from app.services.onboarding import create_application
from app.core.security import hash_api_key


@pytest.fixture(scope="module")
def test_engine():
    admin_engine = create_engine(TEST_DATABASE_URL)
    schema = f"sentinel_test_{uuid4().hex}"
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
    factory = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    session = factory()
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


def _application(db, name: str) -> tuple[Application, str]:
    user = User(full_name="Test Owner", email=f"{uuid4()}@example.test", password_hash="not-a-real-password")
    db.add(user)
    db.flush()
    workspace = Workspace(owner_id=user.id, name=f"Workspace {name}", organization=None, is_synthetic=False)
    db.add(workspace)
    db.flush()
    application, key = create_application(db, workspace_id=workspace.id, name=name, environment="test")
    return application, key


def _post_failed_login(client, key: str, application_id, user: str = "user-a"):
    return client.post(
        "/v1/events",
        headers={"Authorization": f"Bearer {key}"},
        json={
            "application_id": str(application_id),
            "event_type": "LOGIN_FAILED",
            "user_identifier": user,
            "ip_address": "192.0.2.25",
            "metadata": {"reason": "bad_password"},
        },
    )


def test_ingestion_auth_isolation_incident_merge_links_and_stats(client, db):
    app_a, key_a = _application(db, "A")
    app_b, key_b = _application(db, "B")
    db.flush()

    payload = {"application_id": str(app_a.id), "event_type": "LOGIN_FAILED", "ip_address": "192.0.2.25"}
    assert client.post("/v1/events", json=payload).status_code == 401
    assert client.post("/v1/events", headers={"Authorization": "Bearer wrong"}, json=payload).status_code == 401
    assert _post_failed_login(client, key_a, app_b.id).status_code == 401

    for _ in range(20):
        response = _post_failed_login(client, key_a, app_a.id)
        assert response.status_code == 201, response.text
    assert _post_failed_login(client, key_b, app_b.id, user="user-b").status_code == 201

    incidents_a = db.query(Incident).filter(Incident.application_id == app_a.id).all()
    incidents_b = db.query(Incident).filter(Incident.application_id == app_b.id).all()
    assert len(incidents_a) == 1
    assert incidents_b == []
    incident = incidents_a[0]
    assert incident.risk_score == 43
    assert incident.severity == "MEDIUM"
    assert {entry["rule_id"]: entry["points"] for entry in incident.risk_breakdown} == {"S1": 3, "W1": 40}

    linked_ids = {row.event_id for row in db.query(IncidentEvent).filter(IncidentEvent.incident_id == incident.id)}
    linked_apps = {row.application_id for row in db.query(Event).filter(Event.id.in_(linked_ids))}
    assert linked_apps == {app_a.id}

    # More matching activity in the 60-minute window merges into the same incident.
    for _ in range(2):
        assert _post_failed_login(client, key_a, app_a.id).status_code == 201
    assert db.query(Incident).filter(Incident.application_id == app_a.id).count() == 1

    stats = client.get("/v1/stats/overview", headers={"Authorization": "Bearer test-analyst"})
    assert stats.status_code == 200
    assert stats.json()["events_total"] == 23
    assert stats.json()["incidents_by_severity"]["MEDIUM"] == 1
    assert len(stats.json()["events_per_hour"]) == 24


def test_application_key_storage_is_hash_only(db):
    application, key = _application(db, "hash-check")
    assert application.api_key is None
    assert application.api_key_hash == hash_api_key(key)
    assert application.api_key_prefix == key[:8]
