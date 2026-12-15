import pytest

from app.ai import mitre, provider
from app.core.config import Settings


def test_mitre_candidates_are_restricted_to_verified_code_table():
    assert mitre.candidates(["W1", "W2"]) == ["T1110", "T1110.004"]
    assert mitre.validate_selection(["T1110.004"], ["W2"]) == [{"id": "T1110.004", "name": "Credential Stuffing"}]
    with pytest.raises(ValueError):
        mitre.validate_selection(["T1190"], ["W1"])


def test_provider_retries_rate_limit_twice_then_fails(monkeypatch):
    class RateLimited(Exception):
        status_code = 429
    class Completions:
        calls = 0
        def create(self, **kwargs):
            self.calls += 1
            raise RateLimited("do not leak prompt or key")
    completions = Completions()
    class Client:
        def __init__(self, **kwargs):
            self.chat = type("Chat", (), {"completions": completions})()
    monkeypatch.setattr(provider, "Groq", Client)
    monkeypatch.setattr(provider, "get_settings", lambda: Settings(groq_api_key="test-secret", groq_model="test-model"))
    monkeypatch.setattr(provider.time, "sleep", lambda _: None)
    with pytest.raises(provider.ProviderError) as error:
        provider.complete("private-system", "private-data")
    assert completions.calls == 3
    assert "test-secret" not in str(error.value) and "private-data" not in str(error.value)
