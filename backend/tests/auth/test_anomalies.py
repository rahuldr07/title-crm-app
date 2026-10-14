from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision, run_jobs
from tests.permissions.conftest import join_role, person
from titlecrm.core import security
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.modules.notifications import jobs as notify_jobs
from titlecrm.modules.permissions.models import BuiltinRole


@pytest.fixture(autouse=True)
def configured(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    yield
    settings.cache_clear()


def work(engine: AsyncEngine, tenant: UUID) -> Work:
    ctx = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("notifications.sweep_security"), tenant_id=tenant
    )
    return Work(ctx, engine)


def log(
    owner: Engine,
    tenant: UUID,
    kind: str,
    account: UUID | None,
    **extra: Any,
) -> None:
    ago: timedelta = extra.get("ago", timedelta(minutes=5))
    ip: str | None = extra.get("ip")
    detail: str = extra.get("detail", "{}")
    with owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO security_events"
                " (id, tenant_id, account_id, kind, detail, ip_address, created_at)"
                " VALUES (:id, :t, :a, :k, CAST(:d AS jsonb), CAST(:ip AS inet), :at)"
            ),
            {
                "id": uuid7(),
                "t": tenant,
                "a": account,
                "k": kind,
                "d": detail,
                "ip": ip,
                "at": datetime.now(UTC) - ago,
            },
        )


async def titles(engine: AsyncEngine, tenant: UUID, admin: UUID) -> list[str]:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=tenant)
    async with transaction(engine, ctx, read_only=True) as scoped:
        rows = await scoped.db.scalars(
            text(
                "SELECT title FROM notifications WHERE account_id = :a AND kind = 'security_alert'"
                " ORDER BY title"
            ).bindparams(a=admin)
        )
        return list(rows)


async def admin_and_victim(engine: AsyncEngine, tenant: UUID) -> tuple[UUID, UUID]:
    admin = await person(engine, tenant)
    await join_role(engine, tenant, admin, BuiltinRole.ADMIN)
    victim = await person(engine, tenant)
    await join_role(engine, tenant, victim, BuiltinRole.STAFF)
    return admin, victim


async def test_failed_sign_ins_from_three_networks_alert_the_audit_viewers(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    for index in range(6):
        log(
            owner,
            tenant,
            "sign_in.failed",
            victim,
            ago=timedelta(minutes=index),
            ip=f"8.8.{index % 3}.1",
        )
    await notify_jobs.sweep_security(work(company_engine, tenant))
    [title] = await titles(company_engine, tenant, admin)
    assert title == "Repeated failed sign-ins for Asha Rao"
    assert await titles(company_engine, tenant, victim) == []


async def test_the_alert_is_sent_once_however_often_the_check_runs(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    for index in range(6):
        log(owner, tenant, "sign_in.failed", victim, ip=f"8.8.{index}.1")
    for _ in range(3):
        await notify_jobs.sweep_security(work(company_engine, tenant))
        await notify_jobs.watch_security(work(company_engine, tenant))
    assert len(await titles(company_engine, tenant, admin)) == 1


async def test_failures_from_one_network_do_not_alert(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    for _ in range(30):
        log(owner, tenant, "sign_in.failed", victim, ip="8.8.8.8")
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == []


async def test_many_refusals_alert(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    for index in range(10):
        log(owner, tenant, "permission.refused", victim, ago=timedelta(minutes=index))
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == ["Many refused actions by Asha Rao"]


async def test_mass_session_revocation_alerts(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, _ = await admin_and_victim(company_engine, tenant)
    log(owner, tenant, "sessions.revoked_by_admin", None, detail='{"sessions": 6}')
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == []
    log(
        owner, tenant, "sessions.revoked_all", None, ago=timedelta(minutes=2), detail='{"count": 5}'
    )
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == ["Many sessions were ended at once"]


async def test_a_first_ever_sign_in_has_no_history_to_be_new_against(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    log(owner, tenant, "session.issued", victim, ago=timedelta(minutes=5), ip="5.5.5.5")
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == []


async def test_a_sign_in_from_a_new_network_alerts_but_the_same_block_does_not(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    log(owner, tenant, "session.issued", victim, ago=timedelta(days=20), ip="7.7.7.7")
    log(owner, tenant, "session.issued", victim, ago=timedelta(minutes=3), ip="7.7.7.200")
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == []
    log(owner, tenant, "session.issued", victim, ago=timedelta(minutes=2), ip="9.9.9.9")
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == ["Asha Rao signed in from a new network"]


async def test_a_support_session_always_alerts_the_company(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    log(
        owner,
        tenant,
        "impersonation.started",
        victim,
        detail='{"by_name": "Meera Iyer", "reason": "Stuck order 4411"}',
    )
    await notify_jobs.sweep_security(work(company_engine, tenant))
    await notify_jobs.sweep_security(work(company_engine, tenant))
    [title] = await titles(company_engine, tenant, admin)
    assert title == "A support session was started"
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=tenant)
    async with transaction(company_engine, ctx, read_only=True) as scoped:
        body = await scoped.db.scalar(
            text("SELECT body FROM notifications WHERE account_id = :a").bindparams(a=admin)
        )
    assert "Meera Iyer" in body
    assert "Stuck order 4411" in body


async def test_alerts_stay_inside_their_company(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    other = await provision(company_engine)
    other_admin, _ = await admin_and_victim(company_engine, other)
    for index in range(6):
        log(owner, tenant, "sign_in.failed", victim, ip=f"8.8.{index}.1")
    await notify_jobs.sweep_security(work(company_engine, tenant))
    await notify_jobs.sweep_security(work(company_engine, other))
    assert len(await titles(company_engine, tenant, admin)) == 1
    assert await titles(company_engine, other, other_admin) == []


async def test_the_watch_looks_two_hours_back_and_the_nightly_sweep_a_day(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    for index in range(6):
        log(owner, tenant, "sign_in.failed", victim, ago=timedelta(hours=5), ip=f"8.8.{index}.1")
    await notify_jobs.watch_security(work(company_engine, tenant))
    assert await titles(company_engine, tenant, admin) == []
    await notify_jobs.sweep_security(work(company_engine, tenant))
    assert len(await titles(company_engine, tenant, admin)) == 1


async def test_the_alert_also_goes_by_email_by_default(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    log(owner, tenant, "impersonation.started", victim, detail='{"by_name": "M", "reason": "r"}')
    await notify_jobs.sweep_security(work(company_engine, tenant))
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=tenant)
    async with transaction(company_engine, ctx, read_only=True) as scoped:
        mails = list(
            await scoped.db.scalars(
                text("SELECT subject FROM outgoing_emails WHERE account_id = :a").bindparams(
                    a=admin
                )
            )
        )
    assert mails == ["A support session was started"]


async def test_the_nightly_sweep_is_scheduled_for_every_company(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    with owner.connect() as db:
        found = (
            db.execute(
                text("SELECT local_time::text FROM schedules WHERE tenant_id = :t AND job = :j"),
                {"t": tenant, "j": "notifications.sweep_security"},
            )
            .scalars()
            .all()
        )
    assert found == ["02:30:00"]


async def test_a_watched_event_queues_one_cheap_check_per_company(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, jobs: None
) -> None:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=tenant)
    for _ in range(3):
        async with transaction(company_engine, ctx) as scoped:
            await security.record(scoped, "permission.refused", None, {})
    async with transaction(company_engine, ctx) as scoped:
        await security.record(scoped, "sign_in.password_ok", None, {})
    with owner.connect() as db:
        queued = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = 'notifications.watch_security'"
                " AND args ->> 'tenant_id' = :t AND status = 'todo'"
            ),
            {"t": str(tenant)},
        ).scalar_one()
    assert queued == 1
    await run_jobs(company_engine)


async def test_the_watch_job_alerts_when_the_write_that_queued_it_crossed_a_threshold(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, jobs: None
) -> None:
    admin, victim = await admin_and_victim(company_engine, tenant)
    for index in range(9):
        log(owner, tenant, "permission.refused", victim, ago=timedelta(minutes=index))
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=tenant)
    async with transaction(company_engine, ctx) as scoped:
        await security.record(scoped, "permission.refused", victim, {})
    await run_jobs(company_engine)
    assert await titles(company_engine, tenant, admin) == ["Many refused actions by Asha Rao"]
