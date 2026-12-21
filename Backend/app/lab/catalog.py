from __future__ import annotations

from dataclasses import replace
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.risk.rules import DEFAULT_CONFIG, RULES, Rule, RuleConfig

RULE_INFO: dict[str, tuple[str, str]] = {
    "S1": ("Failed login", "A single failed login attempt."),
    "S2": ("Rate limit hit", "The shop's own rate limiter fired."),
    "S3": ("Authorization denied", "A request was refused by a guard (not an ownership check)."),
    "S4": ("Ownership denied", "Someone asked for another user's order and was refused."),
    "S5": ("Credentials changed", "Email or password was changed on an account."),
    "S6": ("Role change", "A user's admin or seller role was changed."),
    "S7": ("Admin deletion", "An admin deleted a user or product."),
    "S8": ("Bulk data read", "An admin listed all users or all orders (more points for large reads)."),
    "S9": ("Order total tampering", "The order total sent by the browser differs from the server's own total."),
    "W1": ("Brute force", "Repeated failed logins from one IP or against one account inside a short window."),
    "W2": ("Credential stuffing", "Failed logins for many different accounts from the same IP."),
    "W3": ("Success after failures", "A successful login right after a run of failures."),
    "W4": ("Login from a new IP", "A successful login from an IP this account has not used before."),
    "W5": ("Sensitive change after anomalous login", "Email or password changed soon after a suspicious login."),
    "W6": ("Privilege change after anomalous login", "A role change by an account with a suspicious login."),
    "W7": ("Bulk read after anomalous login", "A bulk data read by an account with a suspicious login."),
    "W8": ("Risky cash-on-delivery order", "A high-value COD order that is a first order or ships to a new address (more points after a suspicious login)."),
    "W9": ("Authorization probing", "Several denied requests from one user or IP (more points when they target different orders)."),
    "W10": ("Spam burst", "Many reviews from one user or contact submissions from one IP."),
}

# Extra tunable numbers the engine reads besides the per-rule points, windows and thresholds.
PARAMETERS: dict[str, tuple[str, int | float, int | float, int | float]] = {
    # name: (label, minimum, maximum, step)
    "w1_escalation_count": ("W1 escalation: failures needed", 1, 50, 1),
    "w1_escalation_points": ("W1 escalation: points", 0, 100, 1),
    "w9_ownership_points": ("W9 ownership probing: points", 0, 100, 1),
    "w8_anomalous_points": ("W8 after suspicious login: points", 0, 100, 1),
    "s8_large_export_count": ("S8 large read: record count", 1, 10000, 1),
    "s8_large_export_points": ("S8 large read: points", 0, 100, 1),
    "incident_min_score": ("Score needed to open an incident", 1, 100, 1),
    "cod_high_value_threshold": ("W8 COD high-value threshold", 0, 1000000, 100),
}


class RuleOverride(BaseModel):
    model_config = ConfigDict(extra="forbid")
    points: int | None = Field(default=None, ge=0, le=100)
    window_minutes: int | None = Field(default=None, ge=1, le=120)
    threshold: int | None = Field(default=None, ge=1, le=50)


class LabOverrides(BaseModel):
    """What the analyst wants to change. Unknown fields are rejected, never ignored."""

    model_config = ConfigDict(extra="forbid")
    rules: dict[str, RuleOverride] = Field(default_factory=dict)
    disabled_rules: list[str] = Field(default_factory=list)
    w1_escalation_count: int | None = Field(default=None, ge=1, le=50)
    w1_escalation_points: int | None = Field(default=None, ge=0, le=100)
    w9_ownership_points: int | None = Field(default=None, ge=0, le=100)
    w8_anomalous_points: int | None = Field(default=None, ge=0, le=100)
    s8_large_export_count: int | None = Field(default=None, ge=1, le=10000)
    s8_large_export_points: int | None = Field(default=None, ge=0, le=100)
    incident_min_score: int | None = Field(default=None, ge=1, le=100)
    cod_high_value_threshold: float | None = Field(default=None, ge=0, le=1_000_000)

    @model_validator(mode="after")
    def _known_rules_and_fields(self) -> "LabOverrides":
        for rule_id, override in self.rules.items():
            if rule_id not in RULES:
                raise ValueError(f"Unknown rule '{rule_id}'")
            single = rule_id.startswith("S")
            if single and (override.window_minutes is not None or override.threshold is not None):
                raise ValueError(f"{rule_id} is a single-event rule: only points can be changed")
            if rule_id == "W4" and (override.window_minutes is not None or override.threshold is not None):
                raise ValueError("W4 has no window or threshold: only points can be changed")
        unknown = [rule_id for rule_id in self.disabled_rules if rule_id not in RULES]
        if unknown:
            raise ValueError(f"Unknown rule '{unknown[0]}' in disabled_rules")
        return self

    def is_empty(self) -> bool:
        return not self.model_dump(exclude_defaults=True)


def build_config(overrides: LabOverrides | None) -> RuleConfig:
    """Return a new RuleConfig; the shared DEFAULT_CONFIG is never modified."""
    if overrides is None:
        return DEFAULT_CONFIG
    single, window = dict(DEFAULT_CONFIG.single), dict(DEFAULT_CONFIG.window)
    for rule_id, override in overrides.rules.items():
        table = single if rule_id.startswith("S") else window
        current = table[rule_id]
        table[rule_id] = Rule(
            rule_id,
            current.points if override.points is None else override.points,
            current.window_minutes if override.window_minutes is None else override.window_minutes,
            current.threshold if override.threshold is None else override.threshold,
        )
    scalar = {
        name: getattr(overrides, name)
        for name in PARAMETERS
        if getattr(overrides, name) is not None
    }
    return replace(DEFAULT_CONFIG, single=single, window=window, disabled_rules=frozenset(overrides.disabled_rules), **scalar)


def describe_rules(default_min_score: int, default_cod_threshold: float) -> dict[str, Any]:
    rules = []
    for rule_id in RULES:
        rule = (DEFAULT_CONFIG.single if rule_id.startswith("S") else DEFAULT_CONFIG.window)[rule_id]
        name, description = RULE_INFO[rule_id]
        rules.append({
            "rule_id": rule_id,
            "kind": "single" if rule_id.startswith("S") else "windowed",
            "name": name,
            "description": description,
            "points": rule.points,
            "window_minutes": rule.window_minutes if rule_id.startswith("W") and rule_id != "W4" else None,
            "threshold": rule.threshold if rule_id.startswith("W") and rule_id != "W4" else None,
        })
    defaults = {name: getattr(DEFAULT_CONFIG, name) for name in PARAMETERS if name not in ("incident_min_score", "cod_high_value_threshold")}
    defaults["incident_min_score"] = DEFAULT_CONFIG.incident_min_score if DEFAULT_CONFIG.incident_min_score is not None else default_min_score
    defaults["cod_high_value_threshold"] = DEFAULT_CONFIG.cod_high_value_threshold if DEFAULT_CONFIG.cod_high_value_threshold is not None else default_cod_threshold
    parameters = [
        {"name": name, "label": label, "min": low, "max": high, "step": step, "default": defaults[name]}
        for name, (label, low, high, step) in PARAMETERS.items()
    ]
    return {"rules": rules, "parameters": parameters}
