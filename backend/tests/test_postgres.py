"""Real PostgreSQL acceptance: concurrency, transfers, restart and failure atomicity."""

import hashlib
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app import db_schema as db
from app import dbtool
from app.contracts import load_bundle
from app.domain.runtime import Command, ProfilePatch
from app.postgres import PostgreSQLRepository, PostgreSQLUnitOfWork
from app.replay import command_data, replay_scenario
from app.repository import ServiceError, SQLiteRepository
from app.service import AssessmentService

pytestmark = pytest.mark.postgres


@pytest.fixture
def pg(postgres_url):
    repository = PostgreSQLRepository(postgres_url)
    yield repository
    repository.close()


def snapshot(repository):
    with repository.transaction(write=False) as work:
        return dbtool.postgres_snapshot(work.connection)


def source_database(tmp_path, *, all_cases=False):
    source = tmp_path / "source.sqlite"
    service = AssessmentService(SQLiteRepository(source), load_bundle())
    scenarios = (
        service.bundle.scenarios.scenarios if all_cases else service.bundle.scenarios.scenarios[:1]
    )
    reports = [replay_scenario(service, case) for case in scenarios]
    return source, service, reports[0]["session_id"]


def test_schema_matches_metadata_and_upgrade_is_repeatable(pg, postgres_url):
    dbtool.upgrade(postgres_url)
    with pg.engine.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), db.metadata) == []


def test_concurrent_create_retries_produce_one_session_and_one_response(pg, postgres_url):
    barrier = Barrier(4)

    def create(_):
        repository = PostgreSQLRepository(postgres_url)
        try:
            service = AssessmentService(repository, load_bundle())
            barrier.wait(timeout=10)
            return service.create("same-create")
        finally:
            repository.close()

    with ThreadPoolExecutor(max_workers=4) as executor:
        results = list(executor.map(create, range(4)))
    assert all(result == results[0] for result in results)
    data = snapshot(pg)
    assert len(data["sessions"]) == len(data["commands"]) == 1


def test_concurrent_generation_retry_appends_one_run(pg):
    service = AssessmentService(pg, load_bundle())
    report = replay_scenario(service, service.bundle.scenarios.scenarios[0])
    sid = report["session_id"]
    before = len(service.runs(sid))
    command = Command(**command_data(service, sid))
    barrier = Barrier(3)

    def generate(_):
        barrier.wait(timeout=10)
        return service.generate(sid, command)

    with ThreadPoolExecutor(max_workers=3) as executor:
        results = list(executor.map(generate, range(3)))
    assert all(result == results[0] for result in results)
    assert len(service.runs(sid)) == before + 1


def test_failure_after_remember_rolls_back_run_state_events_and_cache(pg, monkeypatch):
    service = AssessmentService(pg, load_bundle())
    sid = replay_scenario(service, service.bundle.scenarios.scenarios[0])["session_id"]
    before = snapshot(pg)
    original = PostgreSQLUnitOfWork.remember
    command = Command(**command_data(service, sid))

    def fail_after_insert(self, *args):
        original(self, *args)
        raise RuntimeError("injected failure before commit")

    with monkeypatch.context() as patch:
        patch.setattr(PostgreSQLUnitOfWork, "remember", fail_after_insert)
        with pytest.raises(RuntimeError, match="injected failure"):
            service.generate(sid, command)
    assert snapshot(pg) == before
    result = service.generate(sid, command)
    assert service.generate(sid, command) == result
    assert len(service.runs(sid)) == len(before["runs"]) + 1


def test_read_snapshot_stays_consistent_while_other_transaction_commits(pg):
    service = AssessmentService(pg, load_bundle())
    sid = service.create()["assessment"]["session_id"]
    with pg.transaction(write=False) as work:
        initial = work.load(sid)
        before = work.audit(sid)
        with ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(
                service.patch,
                sid,
                ProfilePatch(request_id="writer", base_profile_version=0, updates={"age": 26}),
            )
            assert future.result(timeout=5)["assessment"]["profile"]["version"] == 1
        assert work.load(sid) == initial
        assert work.audit(sid) == before
    assert service.get(sid)["assessment"]["profile"]["version"] == 1


def test_lock_on_one_session_does_not_block_other_session(pg):
    service = AssessmentService(pg, load_bundle())
    first = service.create()["assessment"]["session_id"]
    second = service.create()["assessment"]["session_id"]
    with pg.transaction() as work:
        work.load(first)
        with ThreadPoolExecutor(max_workers=1) as executor:
            result = executor.submit(
                service.patch,
                second,
                ProfilePatch(request_id="independent", base_profile_version=0, updates={"age": 26}),
            ).result(timeout=5)
            assert result["assessment"]["profile"]["version"] == 1


def test_read_transaction_rejects_writes(pg):
    service = AssessmentService(pg, load_bundle())
    sid = service.create()["assessment"]["session_id"]
    before = snapshot(pg)
    with pytest.raises(DBAPIError), pg.transaction(write=False) as work:
        work.save(work.load(sid))
    assert snapshot(pg) == before


def test_terminated_connection_rolls_back_and_next_request_recovers(pg):
    service = AssessmentService(pg, load_bundle())
    sid = service.create()["assessment"]["session_id"]
    before = snapshot(pg)
    with pytest.raises(ServiceError) as error, pg.transaction() as work:
        state = work.load(sid)
        service.event(work, state, "assessment_stopped", reason="injected_rollback_probe")
        pid = work.connection.scalar(text("SELECT pg_backend_pid()"))
        with pg.engine.begin() as other:
            assert other.scalar(text("SELECT pg_terminate_backend(:pid)"), {"pid": pid})
        work.save(state)
    assert error.value.code == "DATABASE_UNAVAILABLE"
    assert snapshot(pg) == before
    request = ProfilePatch(
        request_id="after-reconnect", base_profile_version=0, updates={"age": 26}
    )
    first = service.patch(sid, request)
    assert service.patch(sid, request) == first


def test_unknown_schema_is_rejected_without_changes(pg, postgres_url):
    before = snapshot(pg)
    with pg.engine.begin() as connection:
        connection.execute(text("UPDATE alembic_version SET version_num='future_version'"))
    with pytest.raises(RuntimeError, match="schema"):
        PostgreSQLRepository(postgres_url)
    assert snapshot(pg) == before


def test_full_copy_dry_run_existing_retry_append_and_sqlite_rollback(pg, postgres_url, tmp_path):
    source, original, sid = source_database(tmp_path, all_cases=True)
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    original_snapshot = dbtool.sqlite_snapshot(source)
    dry_run = dbtool.import_sqlite(source, postgres_url, dry_run=True)
    assert dry_run["dry_run"] and not dry_run["verified"]
    assert all(not rows for rows in snapshot(pg).values())
    report = dbtool.import_sqlite(source, postgres_url)
    assert report["verified"] and report["tables"] == dry_run["tables"]
    dbtool.verify(original_snapshot, snapshot(pg))
    migrated = AssessmentService(pg, original.bundle)
    assert migrated.get(sid) == original.get(sid)
    assert migrated.runs(sid) == original.runs(sid)
    assert migrated.audit(sid) == original.audit(sid)
    # A cached create response must remain byte-for-JSON equivalent after migration.
    row = next(row for row in original_snapshot["commands"] if row["session_id"] == "__create__")
    assert migrated.create(row["request_id"]) == row["response"]
    command = ProfilePatch(**command_data(migrated, sid), updates={"age": 27})
    updated = migrated.patch(sid, command)
    assert migrated.patch(sid, command) == updated
    destination = tmp_path / "rollback.sqlite"
    exported = dbtool.export_sqlite(postgres_url, destination)
    assert exported["verified"]
    dbtool.verify(snapshot(pg), dbtool.sqlite_snapshot(destination))
    restored = AssessmentService(SQLiteRepository(destination), original.bundle)
    assert restored.get(sid) == updated
    assert restored.patch(sid, command) == updated
    assert restored.audit(sid) == migrated.audit(sid)
    assert hashlib.sha256(source.read_bytes()).hexdigest() == source_hash


def test_import_failure_is_atomic_and_can_be_retried(pg, postgres_url, tmp_path, monkeypatch):
    source, _, _ = source_database(tmp_path)
    with monkeypatch.context() as patch:

        def fail(*_):
            raise RuntimeError("injected transfer verification failure")

        patch.setattr(dbtool, "verify", fail)
        with pytest.raises(RuntimeError, match="injected transfer"):
            dbtool.import_sqlite(source, postgres_url)
    assert all(not rows for rows in snapshot(pg).values())
    assert dbtool.import_sqlite(source, postgres_url)["verified"]


def test_nonempty_target_and_existing_export_file_are_preserved(pg, postgres_url, tmp_path):
    source, _, _ = source_database(tmp_path)
    dbtool.import_sqlite(source, postgres_url)
    before = snapshot(pg)
    with pytest.raises(ValueError, match="not empty"):
        dbtool.import_sqlite(source, postgres_url)
    with pytest.raises(FileExistsError):
        dbtool.export_sqlite(postgres_url, source)
    assert snapshot(pg) == before


@pytest.mark.parametrize("problem", ["future_schema", "foreign_key", "malformed_json"])
def test_bad_source_is_rejected_without_target_writes(pg, postgres_url, tmp_path, problem):
    source, _, _ = source_database(tmp_path)
    with sqlite3.connect(source) as connection:
        if problem == "future_schema":
            connection.execute("PRAGMA user_version=2")
        elif problem == "foreign_key":
            connection.execute("INSERT INTO evidence VALUES('bad','missing','{}')")
        else:
            connection.execute("UPDATE sessions SET body='not json'")
    with pytest.raises(ValueError):
        dbtool.import_sqlite(source, postgres_url)
    assert all(not rows for rows in snapshot(pg).values())
