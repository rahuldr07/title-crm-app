import logging
import re

from alembic import context
from alembic.runtime.environment import NameFilterParentNames, NameFilterType
from sqlalchemy import Connection, Engine, create_engine, make_url
from sqlalchemy.engine import URL

from titlecrm.core.config import MigrationSettings
from titlecrm.metadata import metadata

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")

PARTITION = re.compile(r"^audit_log_(default|\d{4}_\d{2})$")


def owner_url() -> URL:
    url = MigrationSettings().owner_database_url.get_secret_value()
    return make_url(url).set(drivername="postgresql+psycopg")


def include_name(name: str | None, kind: NameFilterType, parents: NameFilterParentNames) -> bool:
    return not (kind == "table" and name is not None and PARTITION.match(name))


def run(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=metadata(),
        include_name=include_name,
        compare_type=True,
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        context.execute("SET lock_timeout = '5s'")
        context.execute("SET statement_timeout = '60s'")
        context.run_migrations()


def online() -> None:
    given = context.config.attributes.get("connection")
    if isinstance(given, Connection):
        run(given)
        return
    engine = given if isinstance(given, Engine) else create_engine(owner_url())
    with engine.connect() as connection:
        run(connection)


def offline() -> None:
    context.configure(
        url="postgresql+psycopg://",
        target_metadata=metadata(),
        literal_binds=True,
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        context.execute("SET lock_timeout = '5s'")
        context.execute("SET statement_timeout = '60s'")
        context.run_migrations()


if context.is_offline_mode():
    offline()
else:
    online()
