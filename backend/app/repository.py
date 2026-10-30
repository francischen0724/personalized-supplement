"""SQLite unit of work: profile, evidence, events, runs and deduplication commit together."""

import json
import sqlite3
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path
from typing import Protocol

from app.domain.assessment import AssessmentEvent, RecommendationRun
from app.domain.profile import ProfileChange, ProfileEvidence
from app.domain.runtime import SessionRecord


class ServiceError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


class Work(Protocol):
    def load(self, session_id: str) -> SessionRecord: ...
    def save(self, state: SessionRecord) -> None: ...
    def cached(self, session_id: str, request_id: str, fingerprint: str): ...
    def remember(self, session_id: str, request_id: str, fingerprint: str, response: dict): ...
    def finish_reserved_command(self, session_id: str, request_id: str, response: dict): ...
    def evidence(self, session_id: str) -> dict[str, ProfileEvidence]: ...
    def add_evidence(self, session_id: str, evidence: ProfileEvidence): ...
    def add_change(self, session_id: str, change: ProfileChange): ...
    def event(self, event: AssessmentEvent): ...
    def add_run(self, run: RecommendationRun): ...
    def runs(self, session_id: str) -> list[RecommendationRun]: ...
    def audit(self, session_id: str) -> dict: ...


class Repository(Protocol):
    def transaction(self, *, write: bool = True) -> AbstractContextManager[Work]: ...
    def close(self) -> None: ...


class UnitOfWork:
    def __init__(self, connection: sqlite3.Connection):
        self.connection = connection

    def load(self, session_id: str) -> SessionRecord:
        row = self.connection.execute(
            "SELECT body FROM sessions WHERE id=?", (session_id,)
        ).fetchone()
        if row is None:
            raise ServiceError(404, "SESSION_NOT_FOUND", "未找到该评估会话。")
        return SessionRecord.model_validate_json(row[0])

    def save(self, state: SessionRecord) -> None:
        self.connection.execute(
            "INSERT INTO sessions(id,body) VALUES(?,?) "
            "ON CONFLICT(id) DO UPDATE SET body=excluded.body",
            (state.id, state.model_dump_json()),
        )

    def cached(self, session_id: str, request_id: str, fingerprint: str):
        row = self.connection.execute(
            "SELECT fingerprint,response FROM commands WHERE session_id=? AND request_id=?",
            (session_id, request_id),
        ).fetchone()
        if row is None:
            return None
        if row[0] != fingerprint:
            raise ServiceError(409, "REQUEST_ID_REUSED", "同一 request_id 不能用于不同请求。")
        return json.loads(row[1])

    def remember(self, session_id: str, request_id: str, fingerprint: str, response: dict) -> None:
        self.connection.execute(
            "INSERT INTO commands VALUES(?,?,?,?)",
            (session_id, request_id, fingerprint, json.dumps(response, ensure_ascii=False)),
        )

    def finish_reserved_command(self, session_id: str, request_id: str, response: dict) -> None:
        self.connection.execute(
            "UPDATE commands SET response=? WHERE session_id=? AND request_id=?",
            (json.dumps(response, ensure_ascii=False), session_id, request_id),
        )

    def evidence(self, session_id: str) -> dict[str, ProfileEvidence]:
        rows = self.connection.execute(
            "SELECT body FROM evidence WHERE session_id=? ORDER BY rowid", (session_id,)
        )
        records = [ProfileEvidence.model_validate_json(row[0]) for row in rows]
        return {record.id: record for record in records}

    def add_evidence(self, session_id: str, evidence: ProfileEvidence) -> None:
        self.connection.execute(
            "INSERT INTO evidence VALUES(?,?,?)",
            (evidence.id, session_id, evidence.model_dump_json()),
        )

    def add_change(self, session_id: str, change: ProfileChange) -> None:
        self.connection.execute(
            "INSERT INTO changes(session_id,body) VALUES(?,?)",
            (session_id, change.model_dump_json()),
        )

    def event(self, event: AssessmentEvent) -> None:
        self.connection.execute(
            "INSERT INTO events(id,session_id,body) VALUES(?,?,?)",
            (event.id, event.session_id, event.model_dump_json()),
        )

    def add_run(self, run: RecommendationRun) -> None:
        self.connection.execute(
            "INSERT INTO runs VALUES(?,?,?)", (run.id, run.session_id, run.model_dump_json())
        )

    def runs(self, session_id: str) -> list[RecommendationRun]:
        rows = self.connection.execute(
            "SELECT body FROM runs WHERE session_id=? ORDER BY rowid", (session_id,)
        )
        return [RecommendationRun.model_validate_json(row[0]) for row in rows]

    def audit(self, session_id: str) -> dict:
        return {
            "evidence": [e.model_dump(mode="json") for e in self.evidence(session_id).values()],
            "changes": [
                json.loads(row[0])
                for row in self.connection.execute(
                    "SELECT body FROM changes WHERE session_id=? ORDER BY seq", (session_id,)
                )
            ],
            "events": [
                json.loads(row[0])
                for row in self.connection.execute(
                    "SELECT body FROM events WHERE session_id=? ORDER BY seq", (session_id,)
                )
            ],
        }


class SQLiteRepository:
    def close(self) -> None:
        # SQLite connections already live for one transaction only.
        pass

    def __init__(self, path: Path):
        self.path = Path(path).resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.transaction() as work:
            version = work.connection.execute("PRAGMA user_version").fetchone()[0]
            if version not in {0, 1}:
                raise RuntimeError(f"Unsupported database schema version: {version}")
            work.connection.executescript("""
                CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS evidence(
                    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id),
                    body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS changes(
                    seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL REFERENCES sessions(id), body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS events(
                    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
                    session_id TEXT NOT NULL REFERENCES sessions(id), body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS runs(
                    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id),
                    body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS commands(
                    session_id TEXT NOT NULL, request_id TEXT NOT NULL,
                    fingerprint TEXT NOT NULL, response TEXT NOT NULL,
                    PRIMARY KEY(session_id, request_id));
                CREATE INDEX IF NOT EXISTS evidence_by_session ON evidence(session_id);
                CREATE INDEX IF NOT EXISTS changes_by_session ON changes(session_id,seq);
                CREATE INDEX IF NOT EXISTS events_by_session ON events(session_id,seq);
                CREATE INDEX IF NOT EXISTS runs_by_session ON runs(session_id);
                PRAGMA user_version=1;
            """)

    @contextmanager
    def transaction(self, *, write: bool = True):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield UnitOfWork(connection)
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally:
            connection.close()
