from collections.abc import Iterator
from uuid import uuid4

import pytest
import pytest_alembic
from sqlalchemy import Engine

from tests.conftest import Cluster, engine, migration_config


@pytest.fixture
def alembic_config() -> pytest_alembic.Config:
    return pytest_alembic.Config(alembic_config=migration_config())


@pytest.fixture
def alembic_engine(cluster: Cluster) -> Iterator[Engine]:
    fresh = engine(cluster.create_database(f"alembic_{uuid4().hex}"))
    yield fresh
    fresh.dispose()
