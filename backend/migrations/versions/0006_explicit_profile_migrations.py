"""Track explicitly confirmed profile imports per account and device."""
from alembic import op
import sqlalchemy as sa


revision = "0006_explicit_profile_migrations"
down_revision = "0005_account_profile_sync"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "profile_migrations" not in set(inspector.get_table_names()):
        op.create_table(
            "profile_migrations",
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("device_id", sa.String(length=80), nullable=False),
            sa.Column("category", sa.String(length=32), nullable=False),
            sa.Column("payload_hash", sa.String(length=64), nullable=False),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("user_id", "device_id", "category"),
        )


def downgrade() -> None:
    op.drop_table("profile_migrations")
