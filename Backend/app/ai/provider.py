from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass

from groq import Groq

from app.core.config import get_settings

logger = logging.getLogger(__name__)

MAX_COMPLETION_TOKENS = 2000
MAX_RETRIES = 2
MAX_429_RETRIES = 3
MAX_SINGLE_WAIT_SECONDS = 30.0
MAX_CUMULATIVE_WAIT_SECONDS = 45.0

_DURATION_PART_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(ms|m|s)\b", re.IGNORECASE)


@dataclass
class ProviderResponse:
    text: str
    usage: dict[str, int]
    latency_ms: int
    model: str


class ProviderError(RuntimeError):
    def __init__(
        self,
        message: str,
        *,
        latency_ms: int = 0,
        model: str | None = None,
        status_code: int | None = None,
        response=None,
    ):
        super().__init__(message)
        self.latency_ms = latency_ms
        self.model = model
        self.status_code = status_code
        self.response = response
        self.usage: dict[str, int] = {}


def _is_json_mode_error(status, message: str) -> bool:
    return status == 400 and "json" in message


def _parse_duration_seconds(text: str) -> float | None:
    if not text:
        return None
    # Match compound durations like "1m2.5s" or single values like "20.1375s", "350ms".
    compound = re.search(
        r"(?:(\d+(?:\.\d+)?)\s*m\s*)?(\d+(?:\.\d+)?)\s*(ms|s)\b",
        text,
        re.IGNORECASE,
    )
    if compound:
        minutes_str, value_str, unit = compound.groups()
        value = float(value_str)
        total = value / 1000.0 if unit.lower() == "ms" else value
        if minutes_str is not None and unit.lower() == "s":
            total += float(minutes_str) * 60.0
        return total
    parts = _DURATION_PART_RE.findall(text)
    if not parts:
        return None
    total = 0.0
    for amount, unit in parts:
        num = float(amount)
        unit_lower = unit.lower()
        if unit_lower == "ms":
            total += num / 1000.0
        elif unit_lower == "m":
            total += num * 60.0
        else:
            total += num
    return total


def _retry_after_seconds(exc: Exception) -> float | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None) if response is not None else None
    if headers is not None and hasattr(headers, "get"):
        raw = headers.get("retry-after")
        if raw is None:
            raw = headers.get("Retry-After")
        if raw is not None:
            raw_str = str(raw).strip()
            try:
                seconds = float(raw_str)
                if seconds >= 0:
                    return seconds
            except ValueError:
                parsed = _parse_duration_seconds(raw_str)
                if parsed is not None:
                    return parsed
    # Fallback: parse duration from provider message text.
    return _parse_duration_seconds(str(exc))


def complete(system_prompt: str, user_prompt: str) -> ProviderResponse:
    settings = get_settings()

    if not settings.groq_api_key:
        raise ProviderError("GROQ_API_KEY is not configured", model=settings.groq_model, status_code=401)

    client = Groq(
        api_key=settings.groq_api_key,
        timeout=settings.groq_timeout_seconds,
        max_retries=0,
    )

    started = time.monotonic()
    json_mode = True
    retries_5xx = 0
    retries_429 = 0
    cumulative_wait = 0.0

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
            choices = getattr(response, "choices", None) or []
            content = getattr(getattr(choices[0], "message", None), "content", None) if choices else None
            if not content or not str(content).strip():
                raise ProviderError(
                    "AI provider returned an empty response",
                    latency_ms=int((time.monotonic() - started) * 1000),
                    model=settings.groq_model,
                    status_code=502,
                )
            usage = response.usage

            return ProviderResponse(
                text=str(content),
                usage={
                    "prompt_tokens": int(getattr(usage, "prompt_tokens", 0) or 0),
                    "completion_tokens": int(getattr(usage, "completion_tokens", 0) or 0),
                    "total_tokens": int(getattr(usage, "total_tokens", 0) or 0),
                },
                latency_ms=int((time.monotonic() - started) * 1000),
                model=settings.groq_model,
            )

        except ProviderError:
            raise
        except Exception as exc:
            status = getattr(exc, "status_code", None)
            status_code = int(status) if isinstance(status, int) else None
            message = str(exc).lower()

            # JSON mode rejected or JSON generation failed: retry once without it.
            if json_mode and _is_json_mode_error(status_code, message):
                logger.warning("Groq JSON mode failed, retrying without it: %s", str(exc)[:500])
                json_mode = False
                continue

            # Rate limit (429): respect Retry-After with bounded wait budget.
            if status_code == 429 and retries_429 < MAX_429_RETRIES:
                retry_after = _retry_after_seconds(exc)
                wait_seconds = (retry_after + 0.5) if retry_after is not None else float(2 * (2 ** retries_429))
                if wait_seconds <= MAX_SINGLE_WAIT_SECONDS and (cumulative_wait + wait_seconds) <= MAX_CUMULATIVE_WAIT_SECONDS:
                    logger.warning(
                        "Groq 429 rate limited; retry %d/%d after %.2fs (cumulative %.2fs)",
                        retries_429 + 1,
                        MAX_429_RETRIES,
                        wait_seconds,
                        cumulative_wait + wait_seconds,
                    )
                    time.sleep(wait_seconds)
                    cumulative_wait += wait_seconds
                    retries_429 += 1
                    continue

            # Transient 5xx errors: preserve existing retry behavior.
            if status_code is not None and 500 <= status_code < 600 and retries_5xx < MAX_RETRIES:
                time.sleep(0.5 * (2 ** retries_5xx))
                retries_5xx += 1
                continue

            detail = str(exc)
            logger.error("Groq API error: status=%s detail=%s", status_code, detail[:1000])
            raise ProviderError(
                f"Groq request failed ({status_code or 'provider error'}): {detail[:500]}",
                latency_ms=int((time.monotonic() - started) * 1000),
                model=settings.groq_model,
                status_code=status_code,
            ) from None
