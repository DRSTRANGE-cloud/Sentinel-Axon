"""Snapshot the schema before the security foundation changes."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "users" not in existing:
        op.create_table("users", sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")), sa.Column("full_name", sa.String(100), nullable=False), sa.Column("email", sa.String(255), nullable=False, unique=True), sa.Column("password_hash", sa.Text(), nullable=False), sa.Column("role", sa.String(20), server_default="admin"), sa.Column("email_verified", sa.Boolean(), server_default=sa.text("false")), sa.Column("avatar_url", sa.Text()), sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")), sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")))
    if "workspaces" not in existing:
        op.create_table("workspaces", sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")), sa.Column("owner_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("name", sa.String(150), nullable=False), sa.Column("organization", sa.String(150)), sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")))
    if "applications" not in existing:
        op.create_table("applications", sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")), sa.Column("workspace_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False), sa.Column("name", sa.String(120), nullable=False), sa.Column("api_key", sa.String(255), nullable=False, unique=True), sa.Column("environment", sa.String(20), server_default="production"), sa.Column("status", sa.String(20), server_default="active"), sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")))
    if "events" not in existing:
        op.create_table("events", sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True), sa.Column("application_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("applications.id", ondelete="CASCADE"), nullable=False), sa.Column("event_type", sa.String(50), nullable=False), sa.Column("user_identifier", sa.String(100)), sa.Column("ip_address", postgresql.INET()), sa.Column("user_agent", sa.Text()), sa.Column("device_name", sa.String(100)), sa.Column("location", sa.String(100)), sa.Column("metadata", postgresql.JSONB()), sa.Column("risk_points", sa.Integer()), sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")))
    if "incidents" not in existing:
        op.create_table("incidents", sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True), sa.Column("application_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("applications.id", ondelete="CASCADE"), nullable=False), sa.Column("title", sa.String(255), nullable=False), sa.Column("attack_type", sa.String(100)), sa.Column("severity", sa.String(20), nullable=False), sa.Column("risk_score", sa.Integer(), nullable=False), sa.Column("status", sa.String(20)), sa.Column("attack_chain", postgresql.JSONB()), sa.Column("evidence", postgresql.JSONB()), sa.Column("ai_summary", sa.Text()), sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")), sa.Column("resolved_at", sa.DateTime(timezone=True)))
    if "incident_events" not in existing:
        op.create_table("incident_events", sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), primary_key=True), sa.Column("event_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("events.id", ondelete="CASCADE"), primary_key=True))
    if "agent_outputs" not in existing:
        op.create_table("agent_outputs", sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True), sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE")), sa.Column("agent_name", sa.String(100)), sa.Column("output", sa.Text()), sa.Column("confidence", sa.Numeric(5, 2)), sa.Column("processing_time_ms", sa.Integer()), sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")))


def downgrade():
    # Stamped baselines must not remove the pre-existing application schema.
    pass
