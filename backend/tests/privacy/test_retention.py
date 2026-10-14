from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid7

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.privacy.conftest import Team
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Forbidden, Invalid
from titlecrm.core.jobs import Work
from titlecrm.modules.privacy import jobs, queries, rules, service
from titlecrm.modules.privacy.rules import Kind
from titlecrm.modules.privacy.schemas import RetentionUpdate


async def run(engine: AsyncEngine, tenant: UUID, now: datetime) -> None:
    ctx = RequestContext(
        scope=Scope.TENANT,
        actor=SystemActor("privacy.run_retention"),
        tenant_id=tenant,
        now=now,
    )
    await jobs.run_retention(Work(ctx, engine))


def ago(now: datetime, days: int) -> datetime:
    return now - timedelta(days=days)


def put_events(owner: Engine, tenant: UUID, now: datetime, ages: list[int]) -> None:
    with owner.begin() as db:
        for age in ages:
            db.execute(
                text(
                    "INSERT INTO security_events"
                    " (id, tenant_id, kind, detail, created_at, updated_at)"
                    " VALUES (:id, :t, 'sign_in.ok', '{}', :at, :at)"
                ),
                {"id": uuid7(), "t": tenant, "at": ago(now, age)},
            )


def put_audit(owner: Engine, tenant: UUID, now: datetime, ages: list[int]) -> None:
    with owner.begin() as db:
        for age in ages:
            db.execute(
                text(
                    "INSERT INTO audit_log (at, tenant_id, table_name, row_id, operation)"
                    " VALUES (:at, :t, 'tests', :row, 'INSERT')"
                ),
                {"at": ago(now, age), "t": tenant, "row": uuid7()},
            )


COUNTS = {
    "security_events": "SELECT count(*) FROM security_events WHERE tenant_id = :t AND ",
    "audit_log": "SELECT count(*) FROM audit_log WHERE tenant_id = :t AND ",
    "auth_emails": "SELECT count(*) FROM auth_emails WHERE tenant_id = :t AND ",
    "login_challenges": "SELECT count(*) FROM login_challenges WHERE tenant_id = :t AND ",
    "account_links": "SELECT count(*) FROM account_links WHERE tenant_id = :t AND ",
}


def count(owner: Engine, table: str, tenant: UUID, where: str = "true") -> int:
    with owner.connect() as db:
        return db.execute(text(COUNTS[table] + where), {"t": tenant}).scalar_one()


def put_auth(owner: Engine, tenant: UUID, account: UUID, now: datetime) -> None:
    with owner.begin() as db:
        for age, expires in ((200, -150), (2, 5)):
            db.execute(
                text(
                    "INSERT INTO auth_emails (id, tenant_id, account_id, kind, to_address, subject,"
                    " body, created_at, updated_at) VALUES (:id, :t, :a, 'invite', 'a@x.co', 's',"
                    " 'b', :at, :at)"
                ),
                {"id": uuid7(), "t": tenant, "a": account, "at": ago(now, age)},
            )
            db.execute(
                text(
                    "INSERT INTO login_challenges"
                    " (id, tenant_id, account_id, token_hash, expires_at, kind)"
                    " VALUES (:id, :t, :a, :h, :exp, 'enrol')"
                ),
                {
                    "id": uuid7(),
                    "t": tenant,
                    "a": account,
                    "h": uuid7().bytes,
                    "exp": now + timedelta(days=expires),
                },
            )
            db.execute(
                text(
                    "INSERT INTO account_links (id, tenant_id, account_id, purpose, token_hash,"
                    " expires_at) VALUES (:id, :t, :a, 'reset', :h, :exp)"
                ),
                {
                    "id": uuid7(),
                    "t": tenant,
                    "a": account,
                    "h": uuid7().bytes,
                    "exp": now + timedelta(days=expires),
                },
            )


async def test_the_nightly_job_removes_only_expired_rows(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    now = datetime.now(UTC)
    tenant = team.tenant
    put_events(owner, tenant, now, [500, 420, 100, 1])
    put_audit(owner, tenant, now, [500, 100])
    put_auth(owner, tenant, team.first.account, now)
    before = count(owner, "audit_log", tenant, "table_name <> 'tests'")
    await run(company_engine, tenant, now)
    assert count(owner, "security_events", tenant, "kind = 'sign_in.ok'") == 2
    assert count(owner, "audit_log", tenant, "table_name = 'tests'") == 1
    assert count(owner, "audit_log", tenant, "table_name <> 'tests'") >= before
    assert count(owner, "auth_emails", tenant) == 1
    assert count(owner, "login_challenges", tenant) == 1
    assert count(owner, "account_links", tenant) == 1


async def test_a_run_records_what_it_removed_and_a_second_run_removes_nothing(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    now = datetime.now(UTC)
    put_events(owner, team.tenant, now, [500, 450])
    put_audit(owner, team.tenant, now, [600])
    put_auth(owner, team.tenant, team.first.account, now)
    await run(company_engine, team.tenant, now)
    await run(company_engine, team.tenant, now + timedelta(minutes=1))
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        runs = await queries.retention_runs(ctx)
    newest, first = runs[0], runs[1]
    assert first.counts["security_events"] == 2
    assert first.counts["audit_log"] == 1
    assert (first.counts["auth_emails"], first.counts["login_challenges"]) == (1, 1)
    assert first.counts["account_links"] == 1
    assert sum(newest.counts.values()) == 0
    assert (first.truncated, newest.truncated) == (False, False)
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT count(*) FROM security_events WHERE tenant_id = :t"
                " AND kind = 'privacy.retention_run'"
            ),
            {"t": team.tenant},
        ).scalar_one()
    assert logged == 2


async def test_a_long_backlog_goes_in_batches_with_a_transaction_each(
    company_engine: AsyncEngine, team: Team, owner: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = datetime.now(UTC)
    put_events(owner, team.tenant, now, [500 + n for n in range(23)])
    monkeypatch.setattr(rules, "BATCH", 10)
    await run(company_engine, team.tenant, now)
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        runs = await queries.retention_runs(ctx)
    assert runs[0].counts["security_events"] == 23
    assert runs[0].batches >= 3 + len(rules.ENFORCED) - 1
    assert count(owner, "security_events", team.tenant, "kind = 'sign_in.ok'") == 0


async def test_a_run_stops_at_the_batch_ceiling_and_says_so(
    company_engine: AsyncEngine, team: Team, owner: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = datetime.now(UTC)
    put_events(owner, team.tenant, now, [500 + n for n in range(12)])
    monkeypatch.setattr(rules, "BATCH", 2)
    monkeypatch.setattr(rules, "MOST_BATCHES", 3)
    await run(company_engine, team.tenant, now)
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        runs = await queries.retention_runs(ctx)
    assert runs[0].truncated is True
    assert runs[0].counts["security_events"] == 6
    assert count(owner, "security_events", team.tenant, "kind = 'sign_in.ok'") == 6


async def test_the_job_deletes_nothing_from_another_company(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    now = datetime.now(UTC)
    other = await provision(company_engine)
    put_events(owner, other, now, [500, 600])
    put_audit(owner, other, now, [500])
    put_events(owner, team.tenant, now, [500])
    await run(company_engine, team.tenant, now)
    assert count(owner, "security_events", other, "kind = 'sign_in.ok'") == 2
    assert count(owner, "audit_log", other, "table_name = 'tests'") == 1
    assert count(owner, "security_events", team.tenant, "kind = 'sign_in.ok'") == 0


async def test_a_company_cannot_shorten_the_logs_below_thirteen_months(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(Invalid) as refused:
            await service.change_retention(
                ctx, RetentionUpdate(kind=Kind.SECURITY_EVENTS, keep_days=30)
            )
    assert refused.value.code == "privacy.below_minimum"
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(Invalid):
            await service.change_retention(ctx, RetentionUpdate(kind=Kind.AUDIT_LOG, keep_days=396))
    with pytest.raises(DBAPIError, match="log_floor"), owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO retention_settings (id, tenant_id, kind, keep_days)"
                " VALUES (:id, :t, 'audit_log', 30)"
            ),
            {"id": uuid7(), "t": team.tenant},
        )


async def test_a_longer_period_is_honoured_by_the_job(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    now = datetime.now(UTC)
    put_events(owner, team.tenant, now, [450, 500, 800])
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        rows = await service.change_retention(
            ctx, RetentionUpdate(kind=Kind.SECURITY_EVENTS, keep_days=700)
        )
    assert {row.kind: row.keep_days for row in rows}[Kind.SECURITY_EVENTS] == 700
    await run(company_engine, team.tenant, now)
    assert count(owner, "security_events", team.tenant, "kind = 'sign_in.ok'") == 2


async def test_a_shorter_period_for_auth_mail_removes_it_sooner_but_never_below_its_minimum(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    now = datetime.now(UTC)
    put_auth(owner, team.tenant, team.first.account, now)
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(Invalid):
            await service.change_retention(ctx, RetentionUpdate(kind=Kind.AUTH_EMAILS, keep_days=1))
        await service.change_retention(ctx, RetentionUpdate(kind=Kind.AUTH_EMAILS, keep_days=30))
    await run(company_engine, team.tenant, now)
    assert count(owner, "auth_emails", team.tenant) == 1


async def test_the_database_refuses_to_purge_inside_the_floor_or_outside_a_company(
    company_engine: AsyncEngine, team: Team
) -> None:
    now = datetime.now(UTC)
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(DBAPIError, match="at least 13 months"):
            await ctx.db.execute(
                text("SELECT purge_logs('security_events', :before, 10)"),
                {"before": now - timedelta(days=100)},
            )
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests.purge"))
    async with transaction(company_engine, platform) as ctx:
        with pytest.raises(DBAPIError, match="only inside a company"):
            await ctx.db.execute(
                text("SELECT purge_logs('audit_log', :before, 10)"),
                {"before": now - timedelta(days=500)},
            )


async def test_a_new_company_is_on_the_nightly_schedule(
    company_engine: AsyncEngine, team: Team
) -> None:
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        found = (
            await ctx.db.execute(text("SELECT job, time_zone, days FROM schedules ORDER BY job"))
        ).all()
    assert ("privacy.run_retention", "Asia/Kolkata", 127) in [tuple(row) for row in found]


async def test_the_settings_list_shows_defaults_minimums_and_what_is_enforced(
    company_engine: AsyncEngine, team: Team
) -> None:
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        rows = await queries.retention(ctx)
    by_kind = {row.kind: row for row in rows}
    assert set(by_kind) == set(Kind)
    assert by_kind[Kind.SECURITY_EVENTS].minimum_days == 397
    assert by_kind[Kind.AUDIT_LOG].keep_days == 397
    assert by_kind[Kind.NOTIFICATIONS].enforced is False
    assert by_kind[Kind.INBOUND_EMAIL].enforced is False
    assert by_kind[Kind.AUTH_EMAILS].enforced is True


async def test_only_an_admin_can_read_or_change_retention(
    company_engine: AsyncEngine, team: Team
) -> None:
    async with transaction(company_engine, team.ctx(team.first), read_only=True) as ctx:
        with pytest.raises(Forbidden):
            await queries.retention(ctx)
    async with transaction(company_engine, team.ctx(team.first)) as ctx:
        with pytest.raises(Forbidden):
            await service.change_retention(
                ctx, RetentionUpdate(kind=Kind.AUTH_EMAILS, keep_days=60)
            )
        with pytest.raises(Forbidden):
            await service.run_retention_now(ctx)


async def test_running_now_queues_the_job_once(
    company_engine: AsyncEngine, team: Team, owner: Engine, jobs: None
) -> None:
    for _ in range(2):
        async with transaction(company_engine, team.ctx(team.admin)) as ctx:
            await service.run_retention_now(ctx)
    with owner.connect() as db:
        queued = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs WHERE"
                " task_name = 'privacy.run_retention' AND args ->> 'tenant_id' = :t"
                " AND status = 'todo'"
            ),
            {"t": str(team.tenant)},
        ).scalar_one()
    assert queued == 1
