import json
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.ai import mitre, pipeline, prompts, provider
from app.core.config import Settings


def test_mitre_candidates_are_restricted_to_verified_code_table():
    assert mitre.candidates(["W1", "W2"]) == ["T1110", "T1110.004"]
    assert mitre.validate_selection(["T1110.004"], ["W2"]) == [{"id": "T1110.004", "name": "Credential Stuffing"}]
    with pytest.raises(ValueError):
        mitre.validate_selection(["T1190"], ["W1"])


def test_retry_after_header_and_message_parsing():
    exc_header = RuntimeError("rate limited")
    exc_header.response = SimpleNamespace(headers={"retry-after": "12.5"})
    assert provider._retry_after_seconds(exc_header) == pytest.approx(12.5)

    exc_header_upper = RuntimeError("rate limited")
    exc_header_upper.response = SimpleNamespace(headers={"Retry-After": "4"})
    assert provider._retry_after_seconds(exc_header_upper) == pytest.approx(4.0)

    assert provider._retry_after_seconds(RuntimeError("Please try again in 20.1375s.")) == pytest.approx(20.1375)
    assert provider._retry_after_seconds(RuntimeError("Try again in 1m2.5s")) == pytest.approx(62.5)
    assert provider._retry_after_seconds(RuntimeError("Try again in 1m200ms")) == pytest.approx(60.2)
    assert provider._retry_after_seconds(RuntimeError("Try again in 2m")) == pytest.approx(120.0)
    assert provider._retry_after_seconds(RuntimeError("Retry after 350ms")) == pytest.approx(0.35)
    assert provider._retry_after_seconds(RuntimeError("no duration here")) is None


def test_provider_retries_rate_limit_up_to_three_times_with_backoff(monkeypatch):
    class RateLimited(Exception):
        status_code = 429

    slept = []

    class Completions:
        calls = 0

        def create(self, **kwargs):
            self.calls += 1
            assert kwargs["max_completion_tokens"] == 2000
            raise RateLimited("do not leak prompt or key")

    completions = Completions()

    class Client:
        def __init__(self, **kwargs):
            self.chat = type("Chat", (), {"completions": completions})()

    monkeypatch.setattr(provider, "Groq", Client)
    monkeypatch.setattr(provider, "get_settings", lambda: Settings(groq_api_key="test-secret", groq_model="test-model"))
    monkeypatch.setattr(provider.time, "sleep", lambda s: slept.append(s))
    with pytest.raises(provider.ProviderError) as error:
        provider.complete("private-system", "private-data")
    assert completions.calls == 4  # 1 initial + 3 retries
    assert slept == [2.0, 4.0, 8.0]
    assert error.value.status_code == 429
    assert "test-secret" not in str(error.value) and "private-data" not in str(error.value)


def test_provider_aborts_429_retry_when_wait_exceeds_budget(monkeypatch):
    class RateLimited(Exception):
        status_code = 429

    slept = []

    class Completions:
        calls = 0

        def create(self, **kwargs):
            self.calls += 1
            raise RateLimited("Please try again in 35s")

    completions = Completions()

    class Client:
        def __init__(self, **kwargs):
            self.chat = type("Chat", (), {"completions": completions})()

    monkeypatch.setattr(provider, "Groq", Client)
    monkeypatch.setattr(provider, "get_settings", lambda: Settings(groq_api_key="test-secret", groq_model="test-model"))
    monkeypatch.setattr(provider.time, "sleep", lambda s: slept.append(s))
    with pytest.raises(provider.ProviderError) as error:
        provider.complete("sys", "usr")
    assert completions.calls == 1
    assert slept == []
    assert error.value.status_code == 429


def test_public_error_mappings():
    assert pipeline._public_error(provider.ProviderError("x", status_code=429)) == "AI provider is rate limited. Retry in a minute."
    assert pipeline._public_error(provider.ProviderError("x", status_code=401)) == "AI provider rejected the configured credentials."
    assert pipeline._public_error(provider.ProviderError("x", status_code=403)) == "AI provider rejected the configured credentials."
    assert pipeline._public_error(provider.ProviderError("x", status_code=400)) == "AI provider rejected the request."
    assert pipeline._public_error(provider.ProviderError("x", status_code=503)) == "AI provider is temporarily unavailable."
    assert pipeline._public_error(pipeline.OutputValidationError("bad")) == "The model returned output that failed validation."
    assert pipeline._public_error(json.JSONDecodeError("bad", "", 0)) == "The model returned output that failed validation."
    try:
        pipeline.StageAOutput.model_validate({})
    except ValidationError as exc:
        assert pipeline._public_error(exc) == "The model returned output that failed validation."
    assert pipeline._public_error(ValueError("Model cited an event outside this incident")) == "Model cited an event outside this incident"
    assert pipeline._public_error(ValueError("Model cited a rule that did not fire")) == "Model cited a rule that did not fire"
    assert pipeline._public_error(RuntimeError("internal secret traceback")) == "Investigation stage failed."


def test_prompts_compact_json_and_repair_truncation():
    block = prompts.data_block({"a": 1, "b": [2, 3]})
    assert '{"a":1,"b":[2,3]}' in block
    repaired = prompts.repair_prompt("orig", "err", "x" * 2000)
    assert "x" * 1500 in repaired
    assert "x" * 1501 not in repaired
    for stage in pipeline.STAGES:
        text = prompts.stage_prompt(stage, {"ok": True})
        assert "no additional keys" in text
        assert "Empty lists are valid" in text
    ev = SimpleNamespace(
        id="e1", event_type="LOGIN_FAILED", user_identifier=None, ip_address=None,
        user_agent="u" * 120, device_name="", location=None, event_metadata={}, created_at=None,
    )
    cleaned = pipeline._data_event(ev)
    assert set(cleaned.keys()) == {"id", "event_type", "user_agent"}
    assert len(cleaned["user_agent"]) == 80


def test_stage_a_schema_enforces_string_anomalies_and_prompt_consistency():
    valid = pipeline.StageAOutput.model_validate({
        "signals": [{"description": "burst failures", "event_ids": ["e1"], "users": ["u1"], "ips": ["1.2.3.4"]}],
        "anomalies": ["Repeated failures from an unfamiliar IP"],
    })
    assert valid.anomalies == ["Repeated failures from an unfamiliar IP"]
    assert valid.signals[0].event_ids == ["e1"]

    # Model mistakenly placing a Signal-like object inside anomalies must be rejected.
    with pytest.raises(ValidationError) as exc_info:
        pipeline.StageAOutput.model_validate({
            "signals": [],
            "anomalies": [{"description": "burst", "event_ids": ["e1"], "users": ["u1"], "ips": ["1.2.3.4"]}],
        })
    assert "anomalies.0" in str(exc_info.value)

    # Missing required fields must be rejected.
    with pytest.raises(ValidationError):
        pipeline.StageAOutput.model_validate({"signals": []})

    stage_a_prompt = prompts.stage_prompt("log_analysis", {"events": []})
    assert "plain text strings only" in stage_a_prompt
    assert "NEVER objects" in stage_a_prompt

    repaired = prompts.repair_prompt(stage_a_prompt, str(exc_info.value), '{"anomalies":[{}]}')
    assert "plain text strings only, never objects" in repaired
    assert "Original request:\n" + stage_a_prompt in repaired


def test_json_object_strips_markdown_fence_and_rejects_non_dict():
    assert pipeline._json_object('```json\n{"signals":[],"anomalies":[]}\n```') == {"signals": [], "anomalies": []}
    with pytest.raises(ValueError):
        pipeline._json_object('["not-an-object"]')


def test_provider_rejects_empty_response_cleanly(monkeypatch):
    class Completions:
        calls = 0

        def create(self, **kwargs):
            self.calls += 1
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content="   "))],
                usage=SimpleNamespace(prompt_tokens=1, completion_tokens=0, total_tokens=1),
            )

    completions = Completions()

    class Client:
        def __init__(self, **kwargs):
            self.chat = type("Chat", (), {"completions": completions})()

    monkeypatch.setattr(provider, "Groq", Client)
    monkeypatch.setattr(provider, "get_settings", lambda: Settings(groq_api_key="test-secret", groq_model="test-model"))
    with pytest.raises(provider.ProviderError) as error:
        provider.complete("sys", "usr")
    assert completions.calls == 1
    assert error.value.status_code == 502
    assert "empty response" in str(error.value).lower()



