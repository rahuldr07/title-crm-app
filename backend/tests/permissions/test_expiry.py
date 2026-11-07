from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import run_jobs
from tests.permissions.conftest import company, held, join_role, person, second
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work, app
from titlecrm.modules.notifications.jobs import announce_role_expired
from titlecrm.modules.permissions.jobs import sweep
from titlecrm.modules.permissions.membership import NOTICE
from titlecrm.modules.permissions.models import BuiltinRole, Role, RoleGrant


async def cover_until(engine: AsyncEngine, tenant: UUID, who: UUID, ends_at: datetime) -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=made, tenant_id=tenant, name="Payroll cover"))
        await ctx.db.flush()
        ctx.db.add(
            RoleGrant(tenant_id=tenant, role_id=made, permission="pay.view", scope="company")
        )
    await second(engine, tenant, who, made, ends_at)
    return made


def end(owner: Engine, who: UUID) -> None:
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE role_members SET ends_at = now() - interval '1 minute'"
                " WHERE account_id = :a AND NOT is_primary"
            ),
            {"a": who},
        )


async def test_access_ends_at_the_end_date_before_the_job_runs(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    await cover_until(company_engine, tenant, who, datetime.now(UTC) + timedelta(hours=1))
    assert "payroll.view" in await held(company_engine, tenant, who)
    end(owner, who)
    assert "payroll.view" not in await held(company_engine, tenant, who)
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT count(*) FROM role_members WHERE account_id = :a"), {"a": who}
        ).scalar_one()
    assert rows == 2


async def test_the_hourly_job_removes_the_ended_role_once_and_logs_it(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    giver = await person(company_engine, tenant)
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    role = await cover_until(company_engine, tenant, who, datetime.now(UTC) + timedelta(hours=1))
    with owner.begin() as db:
        db.execute(
            text("UPDATE role_members SET given_by = :g WHERE role_id = :r"),
            {"g": giver, "r": role},
        )
    end(owner, who)
    assert await sweep(company_engine) >= 1
    assert await sweep(company_engine) == 0
    with owner.connect() as db:
        left = db.execute(
            text("SELECT role_id, is_primary FROM role_members WHERE account_id = :a"), {"a": who}
        ).all()
        event = db.execute(
            text(
                "SELECT actor_id, detail FROM permission_events WHERE tenant_id = :t"
                " AND detail -> 'change' ? 'role_expired'"
            ),
            {"t": tenant},
        ).one()
        security = db.execute(
            text(
                "SELECT account_id, detail FROM security_events"
                " WHERE tenant_id = :t AND kind = 'permissions.role_expired'"
            ),
            {"t": tenant},
        ).one()
    assert [row.is_primary for row in left] == [True]
    assert event.actor_id is None
    assert event.detail["roles"] == [str(role)]
    assert event.detail["change"]["role_expired"]["given_by"] == str(giver)
    assert (security.account_id, security.detail["role_id"]) == (who, str(role))


async def test_the_expiry_lookup_runs_only_in_the_platform_scope(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    with pytest.raises(DBAPIError, match="runs only in the platform scope"):
        async with transaction(company_engine, company(tenant), read_only=True) as ctx:
            await ctx.db.execute(text("SELECT * FROM expired_role_members()"))


def notices(owner: Engine, tenant: UUID) -> list[Any]:
    with owner.connect() as db:
        return list(
            db.execute(
                text(
                    "SELECT account_id, kind, title, body, link FROM notifications"
                    " WHERE tenant_id = :t ORDER BY created_at, id"
                ),
                {"t": tenant},
            ).all()
        )


@pytest.mark.usefixtures("jobs")
async def test_the_person_and_the_giver_are_told_once_when_the_second_role_ends(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    assert NOTICE in app.tasks
    giver = await person(company_engine, tenant)
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    role = await cover_until(company_engine, tenant, who, datetime.now(UTC) + timedelta(hours=1))
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE role_members SET given_by = :g, ends_at = '2026-11-01T20:00:00Z'"
                " WHERE role_id = :r"
            ),
            {"g": giver, "r": role},
        )
    await sweep(company_engine)
    with owner.connect() as db:
        queued = db.execute(
            text(
                "SELECT args FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = :n AND args ->> 'account_id' = :a"
            ),
            {"n": NOTICE, "a": str(who)},
        ).scalar_one()
    assert (queued["role_id"], queued["tenant_id"], queued["given_by"]) == (
        str(role),
        str(tenant),
        str(giver),
    )
    await run_jobs(company_engine)
    await sweep(company_engine)
    await run_jobs(company_engine)
    assert [
        (row.account_id, row.kind, row.title, row.body, row.link) for row in notices(owner, tenant)
    ] == [
        (
            who,
            "security_alert",
            "Your second role has ended",
            "Payroll cover ended on 2 Nov 2026, as planned. Your job role is unchanged.",
            None,
        ),
        (
            giver,
            "security_alert",
            "A colleague's second role has ended",
            "Payroll cover, which you gave until 2 Nov 2026, has ended.",
            None,
        ),
    ]


async def test_the_notice_names_no_giver_and_survives_a_removed_role(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await person(company_engine, tenant)
    work = Work(
        RequestContext(scope=Scope.TENANT, actor=SystemActor(NOTICE), tenant_id=tenant),
        company_engine,
    )
    ended = datetime(2026, 11, 30, 23, 59, 59, tzinfo=ZoneInfo("America/New_York"))
    gone = uuid7()
    await announce_role_expired(work, who, gone, ended)
    await announce_role_expired(work, who, gone, ended, who)
    assert [(row.account_id, row.title, row.body) for row in notices(owner, tenant)] == [
        (
            who,
            "Your second role has ended",
            "The second role ended on 1 Dec 2026, as planned. Your job role is unchanged.",
        )
    ]
