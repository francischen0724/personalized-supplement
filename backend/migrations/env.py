import os

from alembic import context

from app.db_schema import metadata
from app.postgres import postgres_engine


def migrate(connection):
    context.configure(connection=connection, target_metadata=metadata)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    raise RuntimeError("Use an explicit PostgreSQL connection for migrations.")
elif context.config.attributes.get("connection") is not None:
    migrate(context.config.attributes["connection"])
else:
    url = os.environ.get("SUPPLEMENT_DATABASE_URL")
    if not url:
        raise RuntimeError("Set SUPPLEMENT_DATABASE_URL before running Alembic.")
    engine = postgres_engine(url)
    try:
        with engine.connect() as connection:
            migrate(connection)
    finally:
        engine.dispose()
