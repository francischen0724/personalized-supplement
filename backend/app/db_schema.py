"""M2 persistence only: existing V0 documents and stable ordering, without A+ tables."""

from sqlalchemy import BigInteger, Column, ForeignKey, Identity, Index, MetaData, Table, Text
from sqlalchemy.dialects.postgresql import JSONB

SCHEMA_REVISION = "0001_v0_records"
metadata = MetaData()
sessions = Table(
    "sessions",
    metadata,
    Column("id", Text, primary_key=True),
    Column("body", JSONB, nullable=False),
)
evidence = Table(
    "evidence",
    metadata,
    Column("id", Text, primary_key=True),
    Column("session_id", Text, ForeignKey("sessions.id"), nullable=False),
    Column("body", JSONB, nullable=False),
    Column("seq", BigInteger, Identity(), nullable=False, unique=True),
)
changes = Table(
    "changes",
    metadata,
    Column("seq", BigInteger, Identity(), primary_key=True),
    Column("session_id", Text, ForeignKey("sessions.id"), nullable=False),
    Column("body", JSONB, nullable=False),
)
events = Table(
    "events",
    metadata,
    Column("seq", BigInteger, Identity(), primary_key=True),
    Column("id", Text, nullable=False, unique=True),
    Column("session_id", Text, ForeignKey("sessions.id"), nullable=False),
    Column("body", JSONB, nullable=False),
)
runs = Table(
    "runs",
    metadata,
    Column("id", Text, primary_key=True),
    Column("session_id", Text, ForeignKey("sessions.id"), nullable=False),
    Column("body", JSONB, nullable=False),
    Column("seq", BigInteger, Identity(), nullable=False, unique=True),
)
commands = Table(
    "commands",
    metadata,
    Column("session_id", Text, primary_key=True),
    Column("request_id", Text, primary_key=True),
    Column("fingerprint", Text, nullable=False),
    Column("response", JSONB, nullable=False),
)
TABLES = (sessions, evidence, changes, events, runs, commands)
for table in (evidence, changes, events, runs):
    Index(f"{table.name}_by_session", table.c.session_id, table.c.seq)
