"""Track whether incidents were resolved by an analyst or quiet-period closure."""

from alembic import op
import sqlalchemy as sa


revision = "0004_incident_resolution_reason"
down_revision = "0003_nullable_legacy_api_key"
branch_labels = None
depends_on = None


def upgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("incidents")}
    if "resolution_reason" not in columns:
        op.add_column("incidents", sa.Column("resolution_reason", sa.String(length=30), nullable=True))
    checks = {check["name"] for check in sa.inspect(op.get_bind()).get_check_constraints("incidents")}
    if "ck_incidents_resolution_reason" not in checks:
        op.create_check_constraint(
            "ck_incidents_resolution_reason",
            "incidents",
            "resolution_reason IS NULL OR resolution_reason IN ('analyst','auto_quiet_period')",
        )


def downgrade():
    checks = {check["name"] for check in sa.inspect(op.get_bind()).get_check_constraints("incidents")}
    if "ck_incidents_resolution_reason" in checks:
        op.drop_constraint("ck_incidents_resolution_reason", "incidents", type_="check")
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("incidents")}
    if "resolution_reason" in columns:
        op.drop_column("incidents", "resolution_reason")
