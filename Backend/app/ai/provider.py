from __future__ import annotations

import logging
import time
from dataclasses import dataclass

from groq import Groq

from app.core.config import get_settings

logger = logging.getLogger(__name__)

MAX_COMPLETION_TOKENS = 4000  # reasoning tokens share this budget
MAX_RETRIES = 2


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


def _is_json_mode_error(status, message: str) -> bool:
    return status == 400 and "json" in message


def complete(system_prompt: str, user_prompt: str) -> ProviderResponse:
    settings = get_settings()

    if not settings.groq_api_key:
        raise ProviderError("GROQ_API_KEY is not configured", model=settings.groq_model)

    client = Groq(
        api_key=settings.groq_api_key,
        timeout=settings.groq_timeout_seconds,
        max_retries=0,
    )

    started = time.monotonic()
    json_mode = True
    retries = 0

    while True:
        try:
            kwargs = {
                "model": settings.groq_model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.1,
                "max_completion_tokens": MAX_COMPLETION_TOKENS,
                "extra_body": {"reasoning_effort": "low"},
            }
            if json_mode:
                kwargs["response_format"] = {"type": "json_object"}

            response = client.chat.completions.create(**kwargs)
            usage = response.usage

            return ProviderResponse(
                text=response.choices[0].message.content or "",
                usage={
                    "prompt_tokens": int(getattr(usage, "prompt_tokens", 0) or 0),
                    "completion_tokens": int(getattr(usage, "completion_tokens", 0) or 0),
                    "total_tokens": int(getattr(usage, "total_tokens", 0) or 0),
                },
                latency_ms=int((time.monotonic() - started) * 1000),
                model=settings.groq_model,
            )

        except Exception as exc:
            status = getattr(exc, "status_code", None)
            message = str(exc).lower()

            # JSON mode rejected or JSON generation failed: retry once without it.
            if json_mode and _is_json_mode_error(status, message):
                logger.warning("Groq JSON mode failed, retrying without it: %s", str(exc)[:500])
                json_mode = False
                continue

            # Retry rate limits and transient server errors with backoff.
            transient = status == 429 or (isinstance(status, int) and 500 <= status < 600)
            if transient and retries < MAX_RETRIES:
                time.sleep(0.5 * (2 ** retries))
                retries += 1
                continue

            detail = str(exc)
            logger.error("Groq API error: status=%s detail=%s", status, detail[:1000])
            raise ProviderError(
                f"Groq request failed ({status or 'provider error'}): {detail[:500]}",
                latency_ms=int((time.monotonic() - started) * 1000),
                model=settings.groq_model,
            ) from None