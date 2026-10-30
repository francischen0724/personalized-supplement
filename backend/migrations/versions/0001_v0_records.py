"""Persist the six V0 document collections without changing their business contracts."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0001_v0_records"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "sessions",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("body", JSONB(), nullable=False),
    )
    for name in ("evidence", "runs"):
        op.create_table(
            name,
            sa.Column("id", sa.Text(), primary_key=True),
            sa.Column("session_id", sa.Text(), sa.ForeignKey("sessions.id"), nullable=False),
            sa.Column("body", JSONB(), nullable=False),
            sa.Column("seq", sa.BigInteger(), sa.Identity(), nullable=False, unique=True),
        )
    op.create_table(
        "changes",
        sa.Column("seq", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("session_id", sa.Text(), sa.ForeignKey("sessions.id"), nullable=False),
        sa.Column("body", JSONB(), nullable=False),
    )
    op.create_table(
        "events",
        sa.Column("seq", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("id", sa.Text(), unique=True, nullable=False),
        sa.Column("session_id", sa.Text(), sa.ForeignKey("sessions.id"), nullable=False),
        sa.Column("body", JSONB(), nullable=False),
    )
    op.create_table(
        "commands",
        sa.Column("session_id", sa.Text(), primary_key=True),
        sa.Column("request_id", sa.Text(), primary_key=True),
        sa.Column("fingerprint", sa.Text(), nullable=False),
        sa.Column("response", JSONB(), nullable=False),
    )
    for name in ("evidence", "changes", "events", "runs"):
        op.create_index(f"{name}_by_session", name, ["session_id", "seq"])


def downgrade():
    raise RuntimeError(
        "Use a verified data export for rollback; this migration never drops records."
    )
