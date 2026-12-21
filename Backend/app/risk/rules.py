from dataclasses import dataclass, field
from typing import Mapping


@dataclass(frozen=True)
class Rule:
    rule_id: str
    points: int
    window_minutes: int = 0
    threshold: int = 1


SINGLE_RULES = {
    "S1": Rule("S1", 3),
    "S2": Rule("S2", 10),
    "S3": Rule("S3", 8),
    "S4": Rule("S4", 15),
    "S5": Rule("S5", 10),
    "S6": Rule("S6", 40),
    "S7": Rule("S7", 15),
    "S8": Rule("S8", 10),
    "S9": Rule("S9", 40),
}

WINDOW_RULES = {
    "W1": Rule("W1", 25, 5, 5),
    "W2": Rule("W2", 35, 10, 5),
    "W3": Rule("W3", 30, 10, 5),
    "W4": Rule("W4", 10, 0, 1),
    "W5": Rule("W5", 25, 15, 1),
    "W6": Rule("W6", 20, 30, 1),
    "W7": Rule("W7", 25, 30, 1),
    "W8": Rule("W8", 15, 30, 1),
    "W9": Rule("W9", 25, 10, 3),
    "W10": Rule("W10", 10, 10, 5),
}


WINDOW_TRIGGER_TYPES = frozenset({
    "LOGIN_FAILED", "LOGIN_SUCCESS", "PROFILE_UPDATE", "ROLE_CHANGE", "DATA_EXPORT", "AUTHZ_DENIED",
    "ORDER_PLACED", "REVIEW_CREATED", "CONTACT_SUBMITTED",
})

RULES = {**SINGLE_RULES, **WINDOW_RULES}
INCIDENT_WINDOW_MINUTES = 60
W1_ESCALATION_COUNT = 15
W1_ESCALATION_POINTS = 40
W9_OWNERSHIP_POINTS = 35
W8_ANOMALOUS_POINTS = 30
S8_LARGE_EXPORT_COUNT = 100
S8_LARGE_EXPORT_POINTS = 25
ORDER_TOTAL_TOLERANCE = 0.01
INCIDENT_SCORE_CAP = 100
SEVERITY_BANDS = ((30, "LOW"), (60, "MEDIUM"), (80, "HIGH"), (100, "CRITICAL"))


@dataclass(frozen=True)
class RuleConfig:
    """Every tunable value the engine reads, gathered in one immutable object.

    Production always uses DEFAULT_CONFIG, which is built from the module constants above, so
    behavior is unchanged. The Detection Lab passes modified copies to evaluate rules in a sandbox.
    """

    single: Mapping[str, Rule]
    window: Mapping[str, Rule]
    w1_escalation_count: int
    w1_escalation_points: int
    w9_ownership_points: int
    w8_anomalous_points: int
    s8_large_export_count: int
    s8_large_export_points: int
    order_total_tolerance: float
    cod_high_value_threshold: float | None = None  # None means: use the deployment setting
    incident_min_score: int | None = None  # None means: use the deployment setting
    disabled_rules: frozenset[str] = field(default_factory=frozenset)  # contribute no points


DEFAULT_CONFIG = RuleConfig(
    single=SINGLE_RULES,
    window=WINDOW_RULES,
    w1_escalation_count=W1_ESCALATION_COUNT,
    w1_escalation_points=W1_ESCALATION_POINTS,
    w9_ownership_points=W9_OWNERSHIP_POINTS,
    w8_anomalous_points=W8_ANOMALOUS_POINTS,
    s8_large_export_count=S8_LARGE_EXPORT_COUNT,
    s8_large_export_points=S8_LARGE_EXPORT_POINTS,
    order_total_tolerance=ORDER_TOTAL_TOLERANCE,
)
