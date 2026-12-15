from unittest import TestCase

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.db.database import get_db
from app.main import app


class PublicAndAuthRouteTests(TestCase):
    def setUp(self):
        app.dependency_overrides[get_settings] = lambda: Settings(
            database_url="sqlite:///unused",
            admin_api_token="admin-secret",
            analyst_api_token="analyst-secret",
        )
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.pop(get_settings, None)
        app.dependency_overrides.pop(get_db, None)

    def test_health_is_public(self):
        response = self.client.get("/v1/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")

    def test_ready_reports_ok_when_db_executes(self):
        class HealthyDb:
            def execute(self, _stmt):
                return 1

        app.dependency_overrides[get_db] = lambda: HealthyDb()
        response = self.client.get("/v1/ready")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ready", "service": "sentinel-ai-backend", "database": "ok"})

    def test_ready_returns_503_without_leaking_db_details(self):
        class BrokenDb:
            def execute(self, _stmt):
                raise RuntimeError("postgresql://user:supersecret@db.internal/prod connection refused")

        app.dependency_overrides[get_db] = lambda: BrokenDb()
        response = self.client.get("/v1/ready")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable", "service": "sentinel-ai-backend", "database": "unavailable"})
        self.assertNotIn("supersecret", response.text)
        self.assertNotIn("postgresql://", response.text)

    def test_analyst_check_enforces_token(self):
        self.assertEqual(self.client.get("/v1/auth/check").status_code, 401)
        self.assertEqual(self.client.get("/v1/auth/check", headers={"Authorization": "Bearer wrong"}).status_code, 401)
        ok = self.client.get("/v1/auth/check", headers={"Authorization": "Bearer analyst-secret"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["authorized"], True)

    def test_analyst_reads_fail_closed_when_token_missing(self):
        app.dependency_overrides[get_settings] = lambda: Settings(database_url="sqlite:///unused", admin_api_token=None, analyst_api_token=None)
        response = self.client.get("/v1/events")
        self.assertEqual(response.status_code, 401)

    def test_manual_incident_creation_fails_closed_when_admin_token_missing(self):
        app.dependency_overrides[get_settings] = lambda: Settings(database_url="sqlite:///unused", admin_api_token=None, analyst_api_token=None)
        response = self.client.post("/v1/incidents", json={
            "application_id": "00000000-0000-0000-0000-000000000001",
            "title": "test", "severity": "LOW", "risk_score": 0,
        })
        self.assertEqual(response.status_code, 401)
