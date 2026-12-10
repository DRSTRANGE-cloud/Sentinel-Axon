from dataclasses import dataclass


@dataclass(frozen=True)
class Rule:
    rule_id: str
    points: int
    window_minutes: int = 0
    threshold: int = 1


SINGLE_RULES = {
    "S1": Rule("S1", 3),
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
    "W9": Rule("W9", 25, 10, 3),
}

# Contract-defined rules deliberately deferred to the next rules pass.
DEFERRED_RULES = {
    "S2": Rule("S2", 10),
    "W8": Rule("W8", 15, 30, 1),
    "W10": Rule("W10", 10, 10, 5),
}

WINDOW_TRIGGER_TYPES = frozenset({
    "LOGIN_FAILED", "LOGIN_SUCCESS", "PROFILE_UPDATE", "ROLE_CHANGE", "DATA_EXPORT", "AUTHZ_DENIED",
})

RULES = {**SINGLE_RULES, **WINDOW_RULES}
INCIDENT_WINDOW_MINUTES = 60
W1_ESCALATION_COUNT = 15
W1_ESCALATION_POINTS = 40
W9_OWNERSHIP_POINTS = 35
S8_LARGE_EXPORT_COUNT = 100
S8_LARGE_EXPORT_POINTS = 25
ORDER_TOTAL_TOLERANCE = 0.01
INCIDENT_SCORE_CAP = 100
SEVERITY_BANDS = ((30, "LOW"), (60, "MEDIUM"), (80, "HIGH"), (100, "CRITICAL"))
