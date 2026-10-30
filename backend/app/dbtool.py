"""Explicit schema upgrades and verified, offline SQLite/PostgreSQL data transfers."""

import argparse
import hashlib
import json
import os
import sqlite3
import tempfile
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import select, text

from app import db_schema as db
from app.postgres import check_revision, postgres_engine
from app.repository import SQLiteRepository

BACKEND = Path(__file__).resolve().parents[1]
ORDER = {
    "sessions": ("id",),
    "commands": ("session_id", "request_id"),
    **{name: ("seq",) for name in ("evidence", "changes", "events", "runs")},
}


def upgrade(url):
    engine = postgres_engine(url)
    try:
        with engine.begin() as connection:
            config = Config(str(BACKEND / "alembic.ini"))
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
            check_revision(connection)
    finally:
        engine.dispose()


def canonical(value):
    return json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    )


def snapshot_report(snapshot):
    return {
        name: {
            "count": len(rows),
            # DB collations differ for text IDs; retain seq values to verify audit ordering.
            "sha256": hashlib.sha256(
                canonical(
                    sorted(rows, key=lambda row: tuple(row[key] for key in ORDER[name]))
                ).encode()
            ).hexdigest(),
        }
        for name, rows in snapshot.items()
    }


def verify(expected, actual):
    if snapshot_report(expected) != snapshot_report(actual):
        raise RuntimeError("Transfer verification failed; table counts or content differ.")


def sqlite_snapshot(source: Path):
    source = source.resolve(strict=True)
    connection = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute("BEGIN")
        if connection.execute("PRAGMA user_version").fetchone()[0] != 1:
            raise ValueError("Source SQLite schema must be version 1.")
        if connection.execute("PRAGMA quick_check").fetchall()[0][0] != "ok":
            raise ValueError("Source SQLite integrity check failed.")
        if connection.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Source SQLite contains invalid foreign keys.")
        result = {}
        for table in db.TABLES:
            columns = [column.name for column in table.columns]
            fields = [
                "rowid AS seq" if c == "seq" and table.name in {"evidence", "runs"} else c
                for c in columns
            ]
            # Identifiers originate only from our fixed schema, never from user input.
            query = (
                f"SELECT {','.join(fields)} FROM {table.name} "
                f"ORDER BY {','.join(ORDER[table.name])}"
            )
            rows = [dict(row) for row in connection.execute(query)]
            json_field = "response" if table.name == "commands" else "body"
            for row in rows:
                row[json_field] = json.loads(row[json_field])
                if not isinstance(row[json_field], dict):
                    raise ValueError("Source contains a non-object JSON document.")
            result[table.name] = rows
        snapshot_report(result)  # Reject nonfinite numbers before writing the destination.
        return result
    finally:
        connection.rollback()
        connection.close()


def postgres_snapshot(connection):
    return {
        table.name: [
            dict(row)
            for row in connection.execute(
                select(table).order_by(*(table.c[name] for name in ORDER[table.name]))
            ).mappings()
        ]
        for table in db.TABLES
    }


def empty_target(connection):
    if any(connection.scalar(select(table).limit(1)) is not None for table in db.TABLES):
        raise ValueError(
            "Destination is not empty; import never clears or merges existing records."
        )


def import_sqlite(source, url, *, dry_run=False):
    snapshot = sqlite_snapshot(Path(source))
    engine = postgres_engine(url)
    try:
        with engine.begin() as connection:
            if dry_run:
                connection.execute(text("SET TRANSACTION READ ONLY"))
            check_revision(connection)
            if not dry_run:
                connection.execute(text("SET LOCAL lock_timeout = '10s'"))
                # Excludes app writers and a competing importer during the empty-check/copy.
                connection.execute(
                    text(
                        "LOCK TABLE sessions, evidence, changes, events, runs, commands "
                        "IN SHARE ROW EXCLUSIVE MODE"
                    )
                )
            empty_target(connection)
            if not dry_run:
                for table in db.TABLES:
                    rows = snapshot[table.name]
                    if rows:
                        connection.execute(table.insert(), rows)
                verify(snapshot, postgres_snapshot(connection))
                for table in (db.evidence, db.changes, db.events, db.runs):
                    connection.execute(
                        text(
                            "SELECT setval(pg_get_serial_sequence(:name, 'seq'), "
                            f"COALESCE(MAX(seq), 1), MAX(seq) IS NOT NULL) FROM {table.name}"
                        ),
                        {"name": table.name},
                    )
        return {
            "operation": "import",
            "dry_run": dry_run,
            "verified": not dry_run,
            "tables": snapshot_report(snapshot),
        }
    finally:
        engine.dispose()


def export_sqlite(url, target):
    target = Path(target).resolve()
    if target.exists():
        raise FileExistsError(
            "Export requires a new SQLite filename; existing files are preserved."
        )
    engine = postgres_engine(url)
    try:
        with engine.connect().execution_options(isolation_level="REPEATABLE READ") as connection:
            with connection.begin():
                connection.execute(text("SET TRANSACTION READ ONLY"))
                check_revision(connection)
                snapshot = postgres_snapshot(connection)
    finally:
        engine.dispose()
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        dir=target.parent, prefix=".transfer-", suffix=".sqlite", delete=False
    ) as file:
        temporary = Path(file.name)
    try:
        repository = SQLiteRepository(temporary)
        with repository.transaction() as work:
            for table in db.TABLES:
                columns = [column.name for column in table.columns]
                sql_columns = [
                    "rowid" if c == "seq" and table.name in {"evidence", "runs"} else c
                    for c in columns
                ]
                json_field = "response" if table.name == "commands" else "body"
                values = [
                    tuple(canonical(row[c]) if c == json_field else row[c] for c in columns)
                    for row in snapshot[table.name]
                ]
                work.connection.executemany(
                    f"INSERT INTO {table.name}({','.join(sql_columns)}) "
                    f"VALUES({','.join('?' for _ in columns)})",
                    values,
                )
        verify(snapshot, sqlite_snapshot(temporary))
        # Hard-link publication is atomic and refuses an existing destination on Windows/Linux.
        os.link(temporary, target)
        return {"operation": "export", "verified": True, "tables": snapshot_report(snapshot)}
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("upgrade", "import-sqlite", "export-sqlite"))
    parser.add_argument("--source", type=Path)
    parser.add_argument("--target", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    url = os.environ.get("SUPPLEMENT_DATABASE_URL")
    if not url:
        parser.error("Set SUPPLEMENT_DATABASE_URL; credentials are never command-line arguments.")
    if args.operation == "import-sqlite" and args.source is None:
        parser.error("import-sqlite requires --source")
    if args.operation == "export-sqlite" and args.target is None:
        parser.error("export-sqlite requires --target")
    if args.dry_run and args.operation != "import-sqlite":
        parser.error("--dry-run applies only to import-sqlite")
    if args.report and args.report.exists():
        parser.error("Report already exists; choose a new filename before starting the operation.")
    try:
        if args.operation == "upgrade":
            upgrade(url)
            report = {"operation": "upgrade", "revision": db.SCHEMA_REVISION, "verified": True}
        elif args.operation == "import-sqlite":
            report = import_sqlite(args.source, url, dry_run=args.dry_run)
        else:
            report = export_sqlite(url, args.target)
    except Exception as error:
        # Driver exceptions may contain URLs, SQL parameters or user documents.
        print(f"Database operation failed ({type(error).__name__}); no fallback database selected.")
        return 1
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        with args.report.open("x", encoding="utf-8") as output:
            output.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
