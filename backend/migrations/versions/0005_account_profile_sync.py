"""Add account-scoped profile storage and expiring login sessions."""
from alembic import op
import sqlalchemy as sa


revision = "0005_account_profile_sync"
down_revision = "0004_password_reset_tokens"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "user_sessions" not in tables:
        op.create_table(
            "user_sessions",
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("token_hash"),
        )
    if "account_profiles" not in tables:
        op.create_table(
            "account_profiles",
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("vehicle_number", sa.String(length=16), nullable=True),
            sa.Column("profile_photo_data", sa.Text(), nullable=True),
            sa.Column("emergency_contacts", sa.JSON(), nullable=False),
            sa.Column("saved_places", sa.JSON(), nullable=False),
            sa.Column("emergency_details", sa.JSON(), nullable=False),
            sa.Column("initialized", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("user_id"),
        )
    session_indexes = {index["name"] for index in inspector.get_indexes("user_sessions")} if "user_sessions" in tables else set()
    if "ix_user_sessions_user_id" not in session_indexes:
        op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_user_sessions_user_id", table_name="user_sessions")
    op.drop_table("account_profiles")
    op.drop_table("user_sessions")
