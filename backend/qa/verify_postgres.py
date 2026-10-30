"""Offline M2 acceptance on real PostgreSQL and two independent HTTP server processes."""

import argparse
import hashlib
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from threading import Barrier
from uuid import uuid4

from app import dbtool
from app.contracts import load_bundle
from app.domain.runtime import ProfilePatch
from app.http_demo import Client, local_server, run_demo, run_language_demo
from app.language.prompt import ExtractionPrompt
from app.language.providers import MockProvider
from app.language.service import LanguageService
from app.language_demo import replay_language
from app.postgres import PostgreSQLRepository, postgres_engine
from app.replay import command_data, replay_scenario
from app.repository import SQLiteRepository
from app.service import AssessmentService

ROOT = Path(__file__).resolve().parents[2]


def verify(report_dir, *, restart_container=False):
    url = os.environ.get("SUPPLEMENT_TEST_DATABASE_URL")
    if not url:
        raise ValueError("Set SUPPLEMENT_TEST_DATABASE_URL to a dedicated *_test database.")
    engine = postgres_engine(url)
    if not (engine.url.database or "").endswith("_test"):
        engine.dispose()
        raise ValueError("Acceptance never operates on the application database.")
    report_dir.mkdir(parents=True, exist_ok=False)
    schema = "audit_" + uuid4().hex
    with engine.begin() as connection:
        connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
    scoped = engine.url.update_query_dict({"options": f"-csearch_path={schema}"})
    engine.dispose()
    dbtool.upgrade(scoped)
    source = report_dir / "source.sqlite"
    bundle = load_bundle()
    original = AssessmentService(SQLiteRepository(source), bundle)
    cases = [replay_scenario(original, case) for case in bundle.scenarios.scenarios]
    adapter = MockProvider(bundle)
    language = LanguageService(original, adapter, ExtractionPrompt(bundle))
    language_cases = [
        replay_language(original, language, fixture) for fixture in bundle.mocks.fixtures
    ]
    adapter.close()
    assert all(case["passed"] for case in cases + language_cases)
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    dry_run = dbtool.import_sqlite(source, scoped, dry_run=True)
    copied = dbtool.import_sqlite(source, scoped)
    assert dry_run["tables"] == copied["tables"]
    repository = PostgreSQLRepository(scoped)
    try:
        migrated = AssessmentService(repository, bundle)
        for case in cases:
            sid = case["session_id"]
            assert migrated.get(sid) == original.get(sid)
            assert migrated.audit(sid) == original.audit(sid)
            assert migrated.runs(sid) == original.runs(sid)
    finally:
        repository.close()
    connection_string = scoped.render_as_string(hide_password=False)
    with local_server(
        report_dir / "http-log-location.sqlite", database_url=connection_string
    ) as one:
        structured = run_demo(one)
        free_text = run_language_demo(one)
        first_client = Client(one)
        with local_server(
            report_dir / "second-server.sqlite", database_url=connection_string
        ) as two:
            clients = [first_client, Client(two)]
            barrier = Barrier(2)

            def create(client):
                barrier.wait(timeout=10)
                return client.request(
                    "POST", "/api/sessions", {"request_id": "two-process-create"}, 201
                )

            with ThreadPoolExecutor(max_workers=2) as executor:
                responses = list(executor.map(create, clients))
            assert responses[0] == responses[1]
            sid = responses[0]["assessment"]["session_id"]
            path = f"/api/sessions/{sid}"
            command = {
                "request_id": "two-process-edit",
                "base_profile_version": 0,
                "updates": {"age": 26},
            }
            barrier = Barrier(2)

            def edit(client):
                barrier.wait(timeout=10)
                return client.request("PATCH", path + "/profile", command)

            with ThreadPoolExecutor(max_workers=2) as executor:
                edits = list(executor.map(edit, clients))
            assert edits[0] == edits[1]
            assert edits[0]["assessment"]["profile"]["version"] == 1
            preserved = first_client.request("GET", path + "/audit")
    if restart_container:
        # Explicit opt-in: this is the repository's local DB container, never an arbitrary service.
        if scoped.host != "127.0.0.1" or scoped.username != "supplement":
            raise ValueError("Container restart requires the project-local PostgreSQL endpoint.")
        subprocess.run(
            ["docker", "compose", "--env-file", str(ROOT / ".env.postgres"), "restart", "postgres"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            timeout=60,
        )
        subprocess.run(
            [
                "docker",
                "compose",
                "--env-file",
                str(ROOT / ".env.postgres"),
                "up",
                "-d",
                "--wait",
                "--wait-timeout",
                "45",
                "postgres",
            ],
            cwd=ROOT,
            check=True,
            capture_output=True,
            timeout=60,
        )
    with local_server(
        report_dir / "restart-server.sqlite", database_url=connection_string
    ) as restarted:
        client = Client(restarted)
        assert client.request("GET", path) == edits[0]
        assert client.request("GET", path + "/audit") == preserved
        assert client.request("PATCH", path + "/profile", command) == edits[0]
    repository = PostgreSQLRepository(scoped)
    try:
        migrated = AssessmentService(repository, bundle)
        migrated.patch(sid, ProfilePatch(**command_data(migrated, sid), updates={"age": 27}))
        rollback = report_dir / "rollback.sqlite"
        exported = dbtool.export_sqlite(scoped, rollback)
        restored = AssessmentService(SQLiteRepository(rollback), bundle)
        assert restored.get(sid) == migrated.get(sid)
        assert restored.audit(sid) == migrated.audit(sid)
        with repository.transaction(write=False) as work:
            final_snapshot = dbtool.postgres_snapshot(work.connection)
        dbtool.verify(final_snapshot, dbtool.sqlite_snapshot(rollback))
    finally:
        repository.close()
    assert hashlib.sha256(source.read_bytes()).hexdigest() == source_hash
    result = {
        "passed": True,
        "created_at": datetime.now(UTC).isoformat(),
        "database": "postgresql",
        "schema": schema,
        "real_model_calls": False,
        "source_unchanged": True,
        "source_replay": cases,
        "mock_language": language_cases,
        "migration": copied,
        "rollback": exported,
        "http_structured": structured,
        "http_language": free_text,
        "two_process_create_and_update": True,
        "http_process_restart": True,
        "postgres_container_restart": restart_container,
    }
    (report_dir / "report.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"PASS PostgreSQL migration, HTTP, concurrency, restart and rollback. Report: {report_dir}"
    )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report-dir", type=Path, required=True)
    parser.add_argument("--restart-container", action="store_true")
    args = parser.parse_args()
    verify(args.report_dir, restart_container=args.restart_container)


if __name__ == "__main__":
    main()
