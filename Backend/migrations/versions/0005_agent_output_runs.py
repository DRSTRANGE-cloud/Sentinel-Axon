"""Group stage rows into investigation runs."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0005_agent_output_runs"
down_revision = "0004_incident_resolution_reason"
branch_labels = None
depends_on = None


def upgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("agent_outputs")}
    if "run_id" not in columns:
        op.add_column("agent_outputs", sa.Column("run_id", postgresql.UUID(as_uuid=True), nullable=True))
        op.execute("UPDATE agent_outputs SET run_id = id WHERE run_id IS NULL")
        op.alter_column("agent_outputs", "run_id", nullable=False)
    indexes = {item["name"] for item in sa.inspect(op.get_bind()).get_indexes("agent_outputs")}
    if "ix_agent_outputs_run_id" not in indexes:
        op.create_index("ix_agent_outputs_run_id", "agent_outputs", ["run_id"])


def downgrade():
    indexes = {item["name"] for item in sa.inspect(op.get_bind()).get_indexes("agent_outputs")}
    if "ix_agent_outputs_run_id" in indexes:
        op.drop_index("ix_agent_outputs_run_id", table_name="agent_outputs")
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("agent_outputs")}
    if "run_id" in columns:
        op.drop_column("agent_outputs", "run_id")
