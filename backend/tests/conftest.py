import json
import os
from uuid import uuid4

import pytest

from app.contracts import DATA_DIR, FILES
from app.dbtool import upgrade
from app.main import create_app
from app.postgres import PostgreSQLRepository, postgres_engine
from app.repository import SQLiteRepository


def pytest_addoption(parser):
    parser.addoption(
        "--postgres", action="store_true", help="Run storage-backed tests on PostgreSQL"
    )


def pytest_configure(config):
    config.addinivalue_line(
        "markers", "postgres: requires a real dedicated PostgreSQL test database"
    )


@pytest.fixture
def postgres_url(request):
    if not request.config.getoption("--postgres"):
        pytest.skip(
            "Run with --postgres and SUPPLEMENT_TEST_DATABASE_URL for real PostgreSQL checks"
        )
    url = os.environ.get("SUPPLEMENT_TEST_DATABASE_URL")
    if not url:
        pytest.fail("--postgres requires SUPPLEMENT_TEST_DATABASE_URL")
    engine = postgres_engine(url)
    if not (engine.url.database or "").endswith("_test"):
        engine.dispose()
        pytest.fail("PostgreSQL acceptance requires a database name ending in _test")
    schema = "test_" + uuid4().hex
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
        scoped = engine.url.update_query_dict({"options": f"-csearch_path={schema}"})
        upgrade(scoped)
        yield scoped
    finally:
        with engine.begin() as connection:
            # Only this fixture's freshly-created, UUID-named schema is disposable.
            connection.exec_driver_sql(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        engine.dispose()


@pytest.fixture
def repository_factory(request):
    opened = []

    def factory(path):
        repository = (
            PostgreSQLRepository(request.getfixturevalue("postgres_url"))
            if request.config.getoption("--postgres")
            else SQLiteRepository(path)
        )
        opened.append(repository)
        return repository

    yield factory
    for repository in opened:
        repository.close()


@pytest.fixture
def app_factory(request):
    def factory(path, **kwargs):
        if request.config.getoption("--postgres"):
            return create_app(database_url=request.getfixturevalue("postgres_url"), **kwargs)
        return create_app(path, **kwargs)

    return factory


@pytest.fixture
def reopen_repository():
    opened = []

    def reopen(repository):
        repository.close()
        fresh = (
            PostgreSQLRepository(repository.engine.url)
            if isinstance(repository, PostgreSQLRepository)
            else SQLiteRepository(repository.path)
        )
        opened.append(fresh)
        return fresh

    yield reopen
    for repository in opened:
        repository.close()


@pytest.fixture(autouse=True)
def default_to_offline_provider(monkeypatch):
    # Tests opt in to a transport-injected OpenAI adapter explicitly; never use ambient keys.
    monkeypatch.setenv("LLM_PROVIDER", "mock")


@pytest.fixture
def raw_bundle():
    # A fresh copy per test keeps negative fixtures isolated.
    return {
        key: json.loads((DATA_DIR / filename).read_text(encoding="utf-8"))
        for key, (filename, _) in FILES.items()
    }
