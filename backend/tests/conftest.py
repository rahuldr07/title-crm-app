from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID, uuid7

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy import Engine, create_engine, make_url, select, text
from sqlalchemy.ext.asyncio import AsyncEngine
from testcontainers.community.postgres import PostgresContainer

from titlecrm.core import database
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import ENGINE
from titlecrm.core.jobs import app as jobs_app
from titlecrm.core.orm import APP_ROLE

IMAGE = "postgres:16@sha256:1a6ab3f5345eb6dbe04a1349529caabdb0ab09293a09590fad07b2246bfa4b54"
BACKEND = Path(__file__).parents[1]
OWNER = "titlecrm_owner"


@dataclass(frozen=True)
class Cluster:
    host: str
    port: int

    def url(self, user: str, database: str) -> str:
        return f"postgresql://{user}:{user}@{self.host}:{self.port}/{database}"

    def create_database(self, name: str) -> str:
        with psycopg.connect(self.url("postgres", "postgres"), autocommit=True) as admin:
            admin.execute(
                sql.SQL("CREATE DATABASE {} OWNER {}").format(
                    sql.Identifier(name), sql.Identifier(OWNER)
                )
            )
        return self.url(OWNER, name)


def engine(url: str) -> Engine:
    return create_engine(make_url(url).set(drivername="postgresql+psycopg"))


def migration_config() -> Config:
    return Config(toml_file=BACKEND / "pyproject.toml")


@pytest.fixture(scope="session")
def cluster() -> Iterator[Cluster]:
    with PostgresContainer(IMAGE, username="postgres", password="postgres", driver=None) as pg:
        cluster = Cluster(pg.get_container_host_ip(), int(pg.get_exposed_port(5432)))
        with psycopg.connect(cluster.url("postgres", "postgres"), autocommit=True) as admin:
            admin.execute(
                sql.SQL("CREATE ROLE {} LOGIN CREATEROLE PASSWORD {}").format(
                    sql.Identifier(OWNER), sql.Literal(OWNER)
                )
            )
        yield cluster


@pytest.fixture(scope="session")
def app(cluster: Cluster, owner: Engine) -> Iterator[Engine]:
    connected = engine(cluster.url(APP_ROLE, "titlecrm"))
    yield connected
    connected.dispose()


@pytest.fixture(scope="session")
def owner(cluster: Cluster) -> Iterator[Engine]:
    migrated = engine(cluster.create_database("titlecrm"))
    config = migration_config()
    with migrated.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
    with psycopg.connect(cluster.url("postgres", "postgres"), autocommit=True) as admin:
        admin.execute(
            sql.SQL("ALTER ROLE {} LOGIN PASSWORD {}").format(
                sql.Identifier(APP_ROLE), sql.Literal(APP_ROLE)
            )
        )
    yield migrated
    migrated.dispose()


def clear_limits(owner: Engine) -> None:
    with owner.begin() as db:
        db.execute(text("DELETE FROM rate_hits"))
        db.execute(text("DELETE FROM spent_proofs"))


@pytest.fixture(scope="session")
def owner_url(cluster: Cluster, owner: Engine) -> str:
    return cluster.url(OWNER, "titlecrm")


@pytest.fixture(scope="session")
def app_url(cluster: Cluster, owner: Engine) -> str:
    return cluster.url(APP_ROLE, "titlecrm")


@pytest.fixture(scope="session")
async def company_engine(app_url: str) -> AsyncIterator[AsyncEngine]:
    connected = database.create_engine(app_url)
    yield connected
    await connected.dispose()


async def provision(engine: AsyncEngine) -> UUID:
    tenant = uuid7()
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests.provision"))
    async with transaction(engine, platform) as ctx:
        await ctx.db.execute(
            select(text("provision_tenant(:id, :slug, :name)")),
            {"id": tenant, "slug": f"co-{tenant.hex}", "name": "Test company"},
        )
    return tenant


@pytest.fixture
async def tenant(company_engine: AsyncEngine) -> UUID:
    return await provision(company_engine)


@pytest.fixture
def ctx(tenant: UUID) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(uuid7()),
        tenant_id=tenant,
        capabilities=frozenset({"orders.create"}),
    )


@pytest.fixture(scope="session")
async def jobs(app_url: str) -> AsyncIterator[None]:
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("TITLECRM_ENVIRONMENT", "test")
        patch.setenv("TITLECRM_DATABASE_URL", app_url)
        settings.cache_clear()
        async with jobs_app.open_async():
            yield
    settings.cache_clear()


async def run_jobs(engine: AsyncEngine) -> None:
    token = ENGINE.set(engine)
    try:
        await jobs_app.run_worker_async(
            wait=False, install_signal_handlers=False, listen_notify=False
        )
    finally:
        ENGINE.reset(token)
