from sqlalchemy import CheckConstraint, Column, String, Integer, Text, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.sql import func
import uuid

from app.db.database import Base


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (CheckConstraint("resolution_reason IS NULL OR resolution_reason IN ('analyst','auto_quiet_period')", name="ck_incidents_resolution_reason"),)

    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    application_id = Column(
        UUID(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False
    )

    title = Column(
        String,
        nullable=False
    )

    attack_type = Column(
        String(100),
        nullable=True
    )

    severity = Column(
        String,
        nullable=False
    )

    risk_score = Column(
        Integer,
        nullable=False,
        default=0
    )

    status = Column(
        String(30),
        nullable=True
    )

    attack_chain = Column(
        JSONB,
        nullable=True,
        default=list
    )

    evidence = Column(
        JSONB,
        nullable=True,
        default=dict
    )

    ai_summary = Column(
        Text,
        nullable=True
    )

    created_at = Column(
        DateTime,
        server_default=func.now()
    )

    resolved_at = Column(
        DateTime(timezone=True),
        nullable=True
    )
    resolution_reason = Column(String(30), nullable=True)

    risk_breakdown = Column(JSONB, nullable=False, server_default="[]")
    subject = Column(Text, nullable=True)
    last_event_at = Column(DateTime, nullable=True)

    @property
    def description(self):
        return self.ai_summary

    @property
    def recommendation(self):
        if isinstance(self.evidence, dict):
            value = (
                self.evidence.get("recommendation")
                or self.evidence.get("recommendations")
            )
            return str(value) if value else None
        return None

    @property
    def incident_metadata(self):
        return {
            "status": self.status,
            "attack_type": self.attack_type,
            "attack_chain": self.attack_chain,
            "evidence": self.evidence,
        }
