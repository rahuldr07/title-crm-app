import logging
from collections.abc import AsyncIterator
from uuid import uuid4, uuid7

import pytest
from alembic import command
from procrastinate import JobContext
from procrastinate.jobs import Job
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import Cluster, engine, migration_config
from titlecrm.core import database
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import ENGINE
from titlecrm.core.jobs import app as jobs_app
from titlecrm.core.orm import APP_ROLE
from titlecrm.modules.audit import jobs

EXTEND = text("SELECT extend_audit_partitions(:months)")
PARTITIONS = text(
    "SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid"
    " WHERE i.inhparent = 'public.audit_log'::regclass"
)
MONTHS = text(
    "SELECT 'audit_log_' || to_char(date_trunc('month', now()) + make_interval(months => m),"
    " 'YYYY_MM') FROM unnest(CAST(:months AS integer[])) AS m"
)


def partitions(db: Connection) -> set[str]:
    return set(db.execute(PARTITIONS).scalars())


def months(db: Connection, *offsets: int) -> set[str]:
    return set(db.execute(MONTHS, {"months": list(offsets)}).scalars())


def as_platform(db: Connection) -> None:
    db.execute(text("SELECT set_config('app.scope', 'platform', true)"))


def test_extend_audit_partitions_adds_missing_months_and_is_idempotent(app: Engine) -> None:
    with app.connect() as db, db.begin():
        as_platform(db)
        before = partitions(db)
        assert db.execute(EXTEND, {"months": 18}).scalar_one() == 0
        assert partitions(db) - before == months(db, 16, 17, 18)
        assert db.execute(EXTEND, {"months": 18}).scalar_one() == 0
        assert partitions(db) - before == months(db, 16, 17, 18)
        db.rollback()


async def test_extend_audit_partitions_refuses_outside_the_platform_scope(
    company_engine: AsyncEngine,
) -> None:
    for ctx in (
        RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=uuid7()),
        RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("tests")),
    ):
        with pytest.raises(DBAPIError, match="runs only in the platform scope") as refused:
            async with transaction(company_engine, ctx) as scoped:
                await scoped.db.execute(EXTEND, {"months": 1})
        assert getattr(refused.value.orig, "sqlstate", None) == "42501"
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests"))
    with pytest.raises(DBAPIError, match="months must be between 1 and 24"):
        async with transaction(company_engine, platform) as scoped:
            await scoped.db.execute(EXTEND, {"months": 25})


def test_a_new_partition_gets_the_audit_indexes(app: Engine) -> None:
    with app.connect() as db, db.begin():
        as_platform(db)
        db.execute(EXTEND, {"months": 16})
        [added] = months(db, 16)
        definitions = db.execute(
            text("SELECT indexdef FROM pg_indexes WHERE tablename = :name"), {"name": added}
        ).scalars()
        columns = {definition.split(" USING btree ")[1] for definition in definitions}
        assert columns == {"(id, at)", "(tenant_id, at, id)", "(tenant_id, table_name, row_id)"}
        db.rollback()


@pytest.fixture
async def scratch(cluster: Cluster, owner: Engine) -> AsyncIterator[tuple[Engine, AsyncEngine]]:
    name = f"audit_{uuid4().hex}"
    migrated = engine(cluster.create_database(name))
    config = migration_config()
    with migrated.connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
    company = database.create_engine(cluster.url(APP_ROLE, name))
    yield migrated, company
    await company.dispose()
    migrated.dispose()


async def test_the_partition_job_skips_a_month_with_stray_rows_creates_the_rest_and_logs_the_count(
    scratch: tuple[Engine, AsyncEngine],
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    owned, company = scratch
    with owned.begin() as db:
        before = partitions(db)
        db.execute(
            text(
                "INSERT INTO audit_log (at, tenant_id, table_name, row_id, operation)"
                " VALUES (date_trunc('month', now()) + interval '17 months 3 days',"
                " :tenant, 'tests', :row, 'INSERT')"
            ),
            {"tenant": uuid7(), "row": uuid7()},
        )
    monkeypatch.setattr(jobs, "AHEAD", 18)
    probe = Job(queue="default", lock=None, queueing_lock=None, task_name="audit.extend")
    token = ENGINE.set(company)
    try:
        with caplog.at_level(logging.ERROR, logger="titlecrm.audit"):
            await jobs.extend_partitions(
                JobContext(app=jobs_app, job=probe, start_timestamp=0, abort_reason=lambda: None), 0
            )
    finally:
        ENGINE.reset(token)
    with owned.connect() as db:
        assert partitions(db) - before == months(db, 16, 18)
    assert "audit_log_default holds 1 rows" in caplog.text
