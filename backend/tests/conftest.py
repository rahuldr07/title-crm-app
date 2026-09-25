from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy import Engine, create_engine, make_url
from testcontainers.community.postgres import PostgresContainer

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
