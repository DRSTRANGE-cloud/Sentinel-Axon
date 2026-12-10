from unittest import TestCase

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import app


class PublicAndAuthRouteTests(TestCase):
    def setUp(self):
        app.dependency_overrides[get_settings] = lambda: Settings(database_url="sqlite:///unused", admin_api_token=None, analyst_api_token=None)
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.pop(get_settings, None)

    def test_health_is_public(self):
        response = self.client.get("/v1/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")

    def test_analyst_reads_fail_closed_when_token_missing(self):
        response = self.client.get("/v1/events")
        self.assertEqual(response.status_code, 401)

    def test_manual_incident_creation_fails_closed_when_admin_token_missing(self):
        response = self.client.post("/v1/incidents", json={
            "application_id": "00000000-0000-0000-0000-000000000001",
            "title": "test", "severity": "LOW", "risk_score": 0,
        })
        self.assertEqual(response.status_code, 401)
