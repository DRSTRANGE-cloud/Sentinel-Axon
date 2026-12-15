from __future__ import annotations

import time
from dataclasses import dataclass

from groq import Groq

from app.core.config import get_settings


@dataclass
class ProviderResponse:
    text: str
    usage: dict[str, int]
    latency_ms: int
    model: str


class ProviderError(RuntimeError):
    def __init__(self, message: str, *, latency_ms: int = 0, model: str | None = None):
        super().__init__(message)
        self.latency_ms = latency_ms
        self.model = model
        self.usage: dict[str, int] = {}


def complete(system_prompt: str, user_prompt: str) -> ProviderResponse:
    settings = get_settings()
    if not settings.groq_api_key:
        raise ProviderError("GROQ_API_KEY is not configured", model=settings.groq_model)
    client = Groq(api_key=settings.groq_api_key, timeout=settings.groq_timeout_seconds, max_retries=0)
    started = time.monotonic()
    json_mode = True
    retries = 0
    while True:
        try:
            kwargs = {"model": settings.groq_model, "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}], "temperature": 0.1, "max_completion_tokens": 1800}
            if json_mode:
                kwargs["response_format"] = {"type": "json_object"}
            response = client.chat.completions.create(**kwargs)
            choice = response.choices[0]
            text = choice.message.content or ""
            usage = response.usage
            return ProviderResponse(text, {"prompt_tokens": int(getattr(usage, "prompt_tokens", 0) or 0), "completion_tokens": int(getattr(usage, "completion_tokens", 0) or 0), "total_tokens": int(getattr(usage, "total_tokens", 0) or 0)}, int((time.monotonic() - started) * 1000), settings.groq_model)
        except Exception as exc:
            status = getattr(exc, "status_code", None)
            message = str(exc).lower()
            if json_mode and status == 400 and ("response_format" in message or "json_object" in message or "json mode" in message):
                json_mode = False
                continue
            if (status == 429 or isinstance(status, int) and 500 <= status < 600) and retries < 2:
                time.sleep(0.5 * (2 ** retries))
                retries += 1
                continue
            raise ProviderError(f"Groq request failed ({status or 'provider error'})", latency_ms=int((time.monotonic() - started) * 1000), model=settings.groq_model) from None
