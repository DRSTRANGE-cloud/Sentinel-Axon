from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Signal(BaseModel):
    model_config = ConfigDict(extra="forbid")
    description: str
    event_ids: list[str]
    users: list[str]
    ips: list[str]


class StageAOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    signals: list[Signal]
    anomalies: list[str]


class StageBOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hypothesis: str
    threat_supported: bool
    confidence: Literal["low", "medium", "high"]
    evidence_strength: Literal["weak", "moderate", "strong"]
    missing_evidence: list[str]
    mitre: list[str]
    narrative: str


class Recommendation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: str
    priority: Literal["immediate", "short_term", "long_term"]
    rationale: str
    related_rule_ids: list[str]
    executed: bool = False


class StageCOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recommendations: list[Recommendation]
