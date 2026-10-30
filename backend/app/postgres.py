"""PostgreSQL unit of work; preserves the existing service command boundary."""

import hashlib
import json
from contextlib import contextmanager

from sqlalchemy import create_engine, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import make_url
from sqlalchemy.exc import InterfaceError, OperationalError, TimeoutError

from app import db_schema as db
from app.domain.assessment import RecommendationRun
from app.domain.profile import ProfileEvidence
from app.domain.runtime import SessionRecord
from app.repository import ServiceError


def postgres_engine(url: str):
    try:
        parsed = make_url(url)
    except Exception:
        raise ValueError("Invalid PostgreSQL connection configuration.") from None
    if parsed.drivername not in {"postgresql", "postgresql+psycopg"}:
        raise ValueError("Only PostgreSQL with psycopg is supported by this adapter.")
    return create_engine(
        parsed.set(drivername="postgresql+psycopg"),
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_timeout=10,
        connect_args={"connect_timeout": 5},
        hide_parameters=True,
    )


def check_revision(connection):
    exists = connection.scalar(text("SELECT to_regclass('alembic_version')"))
    versions = (
        connection.scalars(text("SELECT version_num FROM alembic_version")).all() if exists else []
    )
    if versions != [db.SCHEMA_REVISION]:
        raise RuntimeError(
            "Unsupported or uninitialized PostgreSQL schema; run app.dbtool upgrade."
        )


def parse(model, body):
    # Strict Pydantic contracts accept persisted timestamps via JSON mode.
    return model.model_validate_json(json.dumps(body, ensure_ascii=False))


class PostgreSQLUnitOfWork:
    def __init__(self, connection, *, write):
        self.connection, self.write = connection, write

    def load(self, session_id):
        query = select(db.sessions.c.body).where(db.sessions.c.id == session_id)
        if self.write:
            query = query.with_for_update()
        body = self.connection.scalar(query)
        if body is None:
            raise ServiceError(404, "SESSION_NOT_FOUND", "未找到该评估会话。")
        return parse(SessionRecord, body)

    def save(self, state):
        statement = insert(db.sessions).values(id=state.id, body=state.model_dump(mode="json"))
        self.connection.execute(
            statement.on_conflict_do_update(
                index_elements=[db.sessions.c.id], set_={"body": statement.excluded.body}
            )
        )

    def cached(self, session_id, request_id, fingerprint):
        if self.write and session_id == "__create__":
            # There is no session row yet. The transaction lock serializes ONLY this create key.
            key = int.from_bytes(
                hashlib.sha256(("supplement:create:" + request_id).encode()).digest()[:8],
                "big",
                signed=True,
            )
            self.connection.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": key})
        row = (
            self.connection.execute(
                select(db.commands).where(
                    db.commands.c.session_id == session_id, db.commands.c.request_id == request_id
                )
            )
            .mappings()
            .first()
        )
        if row is None:
            return None
        if row["fingerprint"] != fingerprint:
            raise ServiceError(409, "REQUEST_ID_REUSED", "同一 request_id 不能用于不同请求。")
        return row["response"]

    def remember(self, session_id, request_id, fingerprint, response):
        self.connection.execute(
            db.commands.insert().values(
                session_id=session_id,
                request_id=request_id,
                fingerprint=fingerprint,
                response=response,
            )
        )

    def finish_reserved_command(self, session_id, request_id, response):
        self.connection.execute(
            db.commands.update()
            .where(db.commands.c.session_id == session_id, db.commands.c.request_id == request_id)
            .values(response=response)
        )

    def bodies(self, table, session_id):
        return self.connection.scalars(
            select(table.c.body).where(table.c.session_id == session_id).order_by(table.c.seq)
        ).all()

    def evidence(self, session_id):
        records = [parse(ProfileEvidence, body) for body in self.bodies(db.evidence, session_id)]
        return {record.id: record for record in records}

    def add_evidence(self, session_id, evidence):
        self.connection.execute(
            db.evidence.insert().values(
                id=evidence.id, session_id=session_id, body=evidence.model_dump(mode="json")
            )
        )

    def add_change(self, session_id, change):
        self.connection.execute(
            db.changes.insert().values(session_id=session_id, body=change.model_dump(mode="json"))
        )

    def event(self, event):
        self.connection.execute(
            db.events.insert().values(
                id=event.id, session_id=event.session_id, body=event.model_dump(mode="json")
            )
        )

    def add_run(self, run):
        self.connection.execute(
            db.runs.insert().values(
                id=run.id, session_id=run.session_id, body=run.model_dump(mode="json")
            )
        )

    def runs(self, session_id):
        return [parse(RecommendationRun, body) for body in self.bodies(db.runs, session_id)]

    def audit(self, session_id):
        return {
            "evidence": [e.model_dump(mode="json") for e in self.evidence(session_id).values()],
            "changes": self.bodies(db.changes, session_id),
            "events": self.bodies(db.events, session_id),
        }


class PostgreSQLRepository:
    def __init__(self, url: str):
        self.engine = postgres_engine(url)
        try:
            with self.engine.connect() as connection:
                check_revision(connection)
        except BaseException:
            self.engine.dispose()
            raise

    @contextmanager
    def transaction(self, *, write=True):
        try:
            with self.engine.connect() as connection:
                connection = connection.execution_options(
                    isolation_level="READ COMMITTED" if write else "REPEATABLE READ"
                )
                with connection.begin():
                    if not write:
                        connection.execute(text("SET TRANSACTION READ ONLY"))
                    connection.execute(text("SET LOCAL lock_timeout = '10s'"))
                    connection.execute(text("SET LOCAL statement_timeout = '30s'"))
                    yield PostgreSQLUnitOfWork(connection, write=write)
        except (OperationalError, InterfaceError, TimeoutError):
            # A lost response can follow a successful commit: retry the SAME request_id.
            raise ServiceError(
                503, "DATABASE_UNAVAILABLE", "暂时无法访问记录，请保留原请求重试。"
            ) from None

    def close(self):
        self.engine.dispose()
