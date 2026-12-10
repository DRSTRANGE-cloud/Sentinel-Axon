"""Add hashed application credentials, incident provenance, and AI run fields."""

import hashlib

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_backend_foundation"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade():
    tables = _tables()
    if "api_key_hash" not in _columns("applications"):
        op.add_column("applications", sa.Column("api_key_hash", sa.String(64), nullable=True))
    if "api_key_prefix" not in _columns("applications"):
        op.add_column("applications", sa.Column("api_key_prefix", sa.String(8), nullable=True))
    if "revoked_at" not in _columns("applications"):
        op.add_column("applications", sa.Column("revoked_at", sa.DateTime(), nullable=True))
    if not next(column["nullable"] for column in sa.inspect(op.get_bind()).get_columns("applications") if column["name"] == "api_key"):
        op.alter_column("applications", "api_key", existing_type=sa.String(255), nullable=True)

    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, api_key FROM applications WHERE api_key IS NOT NULL AND api_key_hash IS NULL")).mappings()
    for row in rows:
        key = row["api_key"]
        bind.execute(sa.text("UPDATE applications SET api_key_hash=:digest, api_key_prefix=:prefix WHERE id=:id"), {"digest": hashlib.sha256(key.encode("utf-8")).hexdigest(), "prefix": key[:8], "id": row["id"]})
    indexes = {item["name"] for item in sa.inspect(bind).get_indexes("applications")}
    if "uq_applications_api_key_hash" not in indexes:
        op.create_index("uq_applications_api_key_hash", "applications", ["api_key_hash"], unique=True)

    if "is_synthetic" not in _columns("workspaces"):
        op.add_column("workspaces", sa.Column("is_synthetic", sa.Boolean(), server_default=sa.text("false"), nullable=False))

    incident_columns = _columns("incidents")
    if "risk_breakdown" not in incident_columns:
        op.add_column("incidents", sa.Column("risk_breakdown", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False))
    if "subject" not in incident_columns:
        op.add_column("incidents", sa.Column("subject", sa.Text(), nullable=True))
    if "last_event_at" not in incident_columns:
        op.add_column("incidents", sa.Column("last_event_at", sa.DateTime(), nullable=True))
        op.execute("UPDATE incidents SET last_event_at = created_at WHERE last_event_at IS NULL")

    if "incident_events" not in tables:
        op.create_table("incident_events", sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), primary_key=True), sa.Column("event_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("events.id", ondelete="CASCADE"), primary_key=True))
    ie_indexes = {item["name"] for item in sa.inspect(bind).get_indexes("incident_events")}
    if "ix_incident_events_event_id" not in ie_indexes:
        op.create_index("ix_incident_events_event_id", "incident_events", ["event_id"])

    if "agent_outputs" not in tables:
        op.create_table(
            "agent_outputs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
            sa.Column("stage", sa.String(40), nullable=False, server_default="log_analysis"),
            sa.Column("status", sa.String(20), nullable=False, server_default="running"),
            sa.Column("output", postgresql.JSONB()), sa.Column("error", sa.Text()), sa.Column("model", sa.Text()),
            sa.Column("latency_ms", sa.Integer()), sa.Column("usage", postgresql.JSONB()),
            sa.Column("event_watermark", sa.DateTime(), nullable=False),
            sa.Column("started_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.Column("finished_at", sa.DateTime()),
            sa.CheckConstraint("stage IN ('log_analysis','threat_investigation','response_recommendation')", name="ck_agent_outputs_stage"),
            sa.CheckConstraint("status IN ('running','succeeded','failed')", name="ck_agent_outputs_status"),
        )
    else:
        output_columns = _columns("agent_outputs")
        if "stage" not in output_columns:
            op.add_column("agent_outputs", sa.Column("stage", sa.String(40), nullable=False, server_default="log_analysis"))
        if "status" not in output_columns:
            op.add_column("agent_outputs", sa.Column("status", sa.String(20), nullable=False, server_default="succeeded"))
        for name, column in (
            ("error", sa.Column("error", sa.Text())), ("model", sa.Column("model", sa.Text())),
            ("latency_ms", sa.Column("latency_ms", sa.Integer())), ("usage", sa.Column("usage", postgresql.JSONB())),
            ("event_watermark", sa.Column("event_watermark", sa.DateTime(), nullable=True)),
            ("started_at", sa.Column("started_at", sa.DateTime(), nullable=True)),
            ("finished_at", sa.Column("finished_at", sa.DateTime(), nullable=True)),
        ):
            if name not in output_columns:
                op.add_column("agent_outputs", column)
        if "output" in output_columns:
            output_type = next(c["type"] for c in sa.inspect(bind).get_columns("agent_outputs") if c["name"] == "output")
            if isinstance(output_type, sa.Text):
                op.alter_column("agent_outputs", "output", type_=postgresql.JSONB(), postgresql_using="to_jsonb(output)")
        else:
            op.add_column("agent_outputs", sa.Column("output", postgresql.JSONB(), nullable=True))
        agent_columns = _columns("agent_outputs")
        if "processing_time_ms" in agent_columns:
            op.execute("UPDATE agent_outputs SET latency_ms = processing_time_ms WHERE latency_ms IS NULL")
        if "created_at" in agent_columns:
            op.execute("UPDATE agent_outputs SET started_at = created_at WHERE started_at IS NULL")
            op.execute("UPDATE agent_outputs SET finished_at = created_at WHERE finished_at IS NULL")
            op.execute("UPDATE agent_outputs SET event_watermark = created_at WHERE event_watermark IS NULL")
        else:
            op.execute("UPDATE agent_outputs SET started_at = CURRENT_TIMESTAMP WHERE started_at IS NULL")
            op.execute("UPDATE agent_outputs SET event_watermark = CURRENT_TIMESTAMP WHERE event_watermark IS NULL")
        op.alter_column("agent_outputs", "event_watermark", nullable=False)
        op.alter_column("agent_outputs", "started_at", nullable=False)
        if "agent_name" in agent_columns:
            op.execute("UPDATE agent_outputs SET stage = CASE WHEN lower(agent_name) LIKE '%threat%' THEN 'threat_investigation' WHEN lower(agent_name) LIKE '%response%' THEN 'response_recommendation' ELSE 'log_analysis' END")
        checks = {item["name"] for item in sa.inspect(bind).get_check_constraints("agent_outputs")}
        if "ck_agent_outputs_stage" not in checks:
            op.create_check_constraint("ck_agent_outputs_stage", "agent_outputs", "stage IN ('log_analysis','threat_investigation','response_recommendation')")
        if "ck_agent_outputs_status" not in checks:
            op.create_check_constraint("ck_agent_outputs_status", "agent_outputs", "status IN ('running','succeeded','failed')")

    event_indexes = {item["name"] for item in sa.inspect(bind).get_indexes("events")}
    for name, columns in (
        ("ix_events_application_created_at", ["application_id", "created_at"]),
        ("ix_events_application_user_created_at", ["application_id", "user_identifier", "created_at"]),
        ("ix_events_application_ip_created_at", ["application_id", "ip_address", "created_at"]),
    ):
        if name not in event_indexes:
            op.create_index(name, "events", columns)


def downgrade():
    bind = op.get_bind()
    for name in ("ix_events_application_ip_created_at", "ix_events_application_user_created_at", "ix_events_application_created_at"):
        op.drop_index(name, table_name="events")
    if "incident_events" in _tables():
        indexes = {item["name"] for item in sa.inspect(bind).get_indexes("incident_events")}
        if "ix_incident_events_event_id" in indexes:
            op.drop_index("ix_incident_events_event_id", table_name="incident_events")
    if "agent_outputs" in _tables():
        columns = _columns("agent_outputs")
        for name in ("ck_agent_outputs_stage", "ck_agent_outputs_status"):
            checks = {item["name"] for item in sa.inspect(bind).get_check_constraints("agent_outputs")}
            if name in checks:
                op.drop_constraint(name, "agent_outputs", type_="check")
        if "output" in columns:
            op.alter_column("agent_outputs", "output", type_=sa.Text(), postgresql_using="output::text")
        for name in ("finished_at", "started_at", "event_watermark", "usage", "latency_ms", "model", "error", "stage", "status"):
            if name in _columns("agent_outputs"):
                op.drop_column("agent_outputs", name)
    for name in ("last_event_at", "subject", "risk_breakdown"):
        if name in _columns("incidents"):
            op.drop_column("incidents", name)
    if "is_synthetic" in _columns("workspaces"):
        op.drop_column("workspaces", "is_synthetic")
    if "uq_applications_api_key_hash" in {item["name"] for item in sa.inspect(bind).get_indexes("applications")}:
        op.drop_index("uq_applications_api_key_hash", table_name="applications")
    for name in ("revoked_at", "api_key_prefix", "api_key_hash"):
        if name in _columns("applications"):
            op.drop_column("applications", name)
