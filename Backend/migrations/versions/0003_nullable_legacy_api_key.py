"""Allow new hashed-only application credentials."""

from alembic import op
import sqlalchemy as sa

revision = "0003_nullable_legacy_api_key"
down_revision = "0002_backend_foundation"
branch_labels = None
depends_on = None


def upgrade():
    columns = {column["name"]: column for column in sa.inspect(op.get_bind()).get_columns("applications")}
    if "api_key" in columns and not columns["api_key"]["nullable"]:
        op.alter_column("applications", "api_key", existing_type=sa.String(255), nullable=True)


def downgrade():
    # Keep nullable for hash-only rows created while this revision was active.
    pass
