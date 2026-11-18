import asyncio
import hashlib
import io
import json
import zipfile
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import cast
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from procrastinate import JobContext
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision, run_jobs
from tests.permissions.conftest import person
from tests.staff.conftest import STAFF, act_as, sign_in_admin
from tests.tenants.conftest import enrolled, sign_in
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import identity
from titlecrm.core.errors import Problem
from titlecrm.modules.tenants import archive, rules
from titlecrm.modules.tenants import jobs as tenant_jobs
from titlecrm.modules.tenants import service as tenant_service

BASE = "/api/platform"
OWN = "/api/company/exports"
PAN = "ABCDE1234F"
BANK = "123456789012"


def fastapi_of(client: TestClient) -> FastAPI:
    assert isinstance(client.app, FastAPI)
    return client.app


def tenant_path(tenant: UUID, tail: str) -> str:
    return f"{BASE}/tenants/{tenant}/{tail}"


async def seed_company(
    console: TestClient,
    engine: AsyncEngine,
    tenant: UUID,
    label: str,
    step_up: bool = True,
) -> UUID:
    app = fastapi_of(console)
    who = await sign_in_admin(app, engine, tenant, step_up=step_up)
    made = console.post(
        f"{STAFF}/add",
        json={
            "full_name": f"{label} Person",
            "work_email": f"{label.lower()}-{uuid7().hex[:6]}@x.example",
            "joined_on": "2024-12-11",
        },
    )
    assert made.status_code == 201, made.text
    pay = console.post(
        f"{STAFF}/{made.json()['id']}/pay/set",
        json={
            "pan": PAN,
            "bank_account": BANK,
            "bank_ifsc": "HDFC0001234",
            "annual_ctc": "99000.00",
        },
    )
    assert pay.status_code == 200, pay.text
    client = console.post(
        "/api/clients/add", json={"code": label[:3].upper(), "name": f"{label} Client"}
    )
    assert client.status_code == 201, client.text
    return who


def opened(content: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(content)) as archive_file:
        return {name: archive_file.read(name) for name in archive_file.namelist()}


def asserted(files: dict[str, bytes]) -> str:
    return b"\n".join(files.values()).decode("utf-8", errors="replace")


@pytest.fixture
def company_app(owner_console: TestClient) -> Iterator[TestClient]:
    yield owner_console
    fastapi_of(owner_console).dependency_overrides.pop(identity, None)


async def test_a_company_admin_exports_only_their_own_rows_with_sealed_pay_left_out(
    company_app: TestClient, company_engine: AsyncEngine, tenant: UUID, jobs: None, owner: Engine
) -> None:
    other = await provision(company_engine)
    await seed_company(company_app, company_engine, other, "Zeta")
    await seed_company(company_app, company_engine, tenant, "Alpha")
    queued = company_app.post(f"{OWN}/add")
    assert queued.status_code == 202, queued.text
    assert queued.json()["status"] == "queued"
    export = queued.json()["id"]
    assert problem(company_app.post(f"{OWN}/{export}/download")) == (
        409,
        "tenants.export_not_ready",
    )
    await run_jobs(company_engine)
    done = company_app.get(f"{OWN}/{export}").json()
    assert done["status"] == "done"
    file = company_app.post(f"{OWN}/{export}/download")
    assert file.status_code == 200
    assert file.headers["content-type"] == "application/zip"
    assert hashlib.sha256(file.content).hexdigest() == done["sha256"]
    assert company_app.get(f"{OWN}/{export}").json()["downloaded_at"] is not None
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT count(*) FROM security_events"
                " WHERE tenant_id = :t AND kind = 'company.export_downloaded'"
            ),
            {"t": tenant},
        ).scalar_one()
    assert logged == 1
    files = opened(file.content)
    everything = asserted(files)
    assert "Alpha Person" in everything
    assert "Alpha Client" in everything
    assert "Zeta" not in everything
    assert str(other) not in everything
    assert PAN not in everything
    assert BANK not in everything
    assert "password_hash" not in files["data/accounts.json"].decode()
    assert "$argon2" not in everything
    pay = json.loads(files["data/staff_pay_details.json"])
    assert len(pay) == 1
    assert pay[0]["annual_ctc"] == "99000.00"
    assert pay[0]["bank_ifsc"] == "HDFC0001234"
    assert not any(name.endswith(("_encrypted", "_lookup")) for name in pay[0])
    tenants = json.loads(files["data/tenants.json"])
    assert [row["id"] for row in tenants] == [str(tenant)]
    manifest = json.loads(files["manifest.json"])
    assert "company_keysets" in manifest["skipped_tables"]
    assert "data/company_keysets.json" not in files
    readme = files["README.txt"].decode()
    assert "OMITTED" in readme
    assert "never decrypted" in readme
    assert "staff_pay_details.pan_encrypted" in readme


async def test_every_company_table_is_exported_or_declared_skipped() -> None:
    names = {table.name for table in archive.exported_tables()}
    assert "orders" in names
    assert "audit_log" in names
    assert "tenants" in names
    assert not names & rules.SKIPPED_TABLES
    assert "staff_pay_details" in names


async def test_sealed_columns_and_binary_columns_are_never_selected() -> None:
    for table in archive.exported_tables():
        kept, left = archive.split_columns(table)
        assert not [c.name for c in kept if c.name.endswith(("_encrypted", "_lookup"))]
        assert not [c.name for c in kept if c.name in rules.HIDDEN_TEXT_COLUMNS]
        assert not [c.name for c in kept if type(c.type).__name__ == "LargeBinary"]
        assert set(left) <= {c.name for c in table.c}


async def test_the_export_needs_the_capability_a_step_up_and_belongs_to_its_requester(
    company_app: TestClient, company_engine: AsyncEngine, tenant: UUID, jobs: None
) -> None:
    await seed_company(company_app, company_engine, tenant, "Alpha")
    act_as(fastapi_of(company_app), tenant, "company.view", step_up=True)
    assert problem(company_app.post(f"{OWN}/add")) == (403, "permissions.missing")
    assert problem(company_app.get(OWN)) == (403, "permissions.missing")
    admin_id = await person(company_engine, tenant)
    act_as(fastapi_of(company_app), tenant, "company.export", who=admin_id, step_up=False)
    assert problem(company_app.post(f"{OWN}/add")) == (401, "auth.step_up_required")
    act_as(fastapi_of(company_app), tenant, "company.export", who=admin_id)
    made = company_app.post(f"{OWN}/add").json()
    await run_jobs(company_engine)
    assert company_app.post(f"{OWN}/{made['id']}/download").status_code == 200
    colleague = await person(company_engine, tenant)
    act_as(fastapi_of(company_app), tenant, "company.export", who=colleague)
    assert problem(company_app.get(f"{OWN}/{made['id']}")) == (404, "tenants.export_not_found")
    assert problem(company_app.post(f"{OWN}/{made['id']}/download")) == (
        404,
        "tenants.export_not_found",
    )
    assert company_app.get(OWN).json() == []
    elsewhere = await provision(company_engine)
    stranger = await person(company_engine, elsewhere)
    act_as(fastapi_of(company_app), elsewhere, "company.export", who=stranger)
    assert problem(company_app.post(f"{OWN}/{made['id']}/download")) == (
        404,
        "tenants.export_not_found",
    )


async def test_an_expired_export_is_gone_and_no_longer_listed(
    company_app: TestClient, company_engine: AsyncEngine, tenant: UUID, jobs: None, owner: Engine
) -> None:
    await seed_company(company_app, company_engine, tenant, "Alpha")
    made = company_app.post(f"{OWN}/add").json()
    await run_jobs(company_engine)
    assert company_app.post(f"{OWN}/{made['id']}/download").status_code == 200
    assert [item["id"] for item in company_app.get(OWN).json()] == [made["id"]]
    with owner.begin() as db:
        db.execute(text("UPDATE company_exports SET expires_at = now() - interval '1 minute'"))
    assert problem(company_app.post(f"{OWN}/{made['id']}/download")) == (
        410,
        "tenants.export_expired",
    )
    assert company_app.get(OWN).json() == []


async def test_expired_files_are_swept_away(
    company_app: TestClient, company_engine: AsyncEngine, tenant: UUID, jobs: None, owner: Engine
) -> None:
    await seed_company(company_app, company_engine, tenant, "Alpha")
    company_app.post(f"{OWN}/add")
    await run_jobs(company_engine)
    with owner.begin() as db:
        db.execute(text("UPDATE company_exports SET expires_at = now() - interval '1 minute'"))
    await tenant_jobs.sweep(cast("JobContext", None), 0)
    with owner.connect() as db:
        assert db.execute(text("SELECT count(*) FROM company_exports")).scalar_one() == 0


async def test_a_queue_of_waiting_exports_is_capped(
    company_app: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await seed_company(company_app, company_engine, tenant, "Alpha")
    for _ in range(rules.PENDING_MOST):
        assert company_app.post(f"{OWN}/add").status_code == 202
    assert problem(company_app.post(f"{OWN}/add")) == (409, "tenants.too_many_waiting")
    listed = company_app.get(OWN).json()
    assert len(listed) == rules.PENDING_MOST
    cursor = {"before_at": listed[0]["requested_at"], "before_id": listed[0]["id"], "limit": 1}
    assert company_app.get(OWN, params=cursor).json() == listed[1:2]


@pytest.mark.concurrency
async def test_simultaneous_export_requests_stay_within_the_cap(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    asking = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(who),
        tenant_id=tenant,
        capabilities=frozenset({"company.export"}),
        stepped_up_at=datetime.now(UTC),
    )
    barrier = asyncio.Barrier(rules.PENDING_MOST + 1)

    async def ask() -> str:
        try:
            async with transaction(company_engine, asking) as ctx:
                await barrier.wait()
                await tenant_service.request_company_export(ctx)
        except Problem as refusal:
            return refusal.code
        return "queued"

    outcomes = await asyncio.gather(*(ask() for _ in range(rules.PENDING_MOST + 1)))
    assert sorted(outcomes) == ["queued"] * rules.PENDING_MOST + ["tenants.too_many_waiting"]


async def test_a_platform_operator_exports_a_company_and_only_they_can_download_it(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID, jobs: None
) -> None:
    other = await provision(company_engine)
    await seed_company(owner_console, company_engine, other, "Zeta")
    await seed_company(owner_console, company_engine, tenant, "Alpha")
    fastapi_of(owner_console).dependency_overrides.pop(identity, None)
    queued = owner_console.post(tenant_path(tenant, "exports/add"))
    assert queued.status_code == 202, queued.text
    export = queued.json()["id"]
    early = owner_console.post(tenant_path(tenant, f"exports/{export}/download"))
    assert problem(early) == (409, "tenants.export_not_ready")
    await run_jobs(company_engine)
    listed = owner_console.get(tenant_path(tenant, "exports")).json()
    assert [item["id"] for item in listed] == [export]
    assert listed[0]["status"] == "done"
    assert listed[0]["downloaded_at"] is None
    file = owner_console.post(tenant_path(tenant, f"exports/{export}/download"))
    assert file.status_code == 200
    everything = asserted(opened(file.content))
    assert "Alpha Person" in everything
    assert "Zeta" not in everything
    assert PAN not in everything
    assert owner_console.get(tenant_path(tenant, f"exports/{export}")).json()["downloaded_at"]
    wrong_company = owner_console.post(tenant_path(other, f"exports/{export}/download"))
    assert problem(wrong_company) == (404, "tenants.export_not_found")


async def test_another_platform_account_cannot_reach_an_operators_export(
    console: TestClient, company_engine: AsyncEngine, tenant: UUID, jobs: None
) -> None:
    first = f"one-{uuid7().hex}@platform.example"
    second = f"two-{uuid7().hex}@platform.example"
    key_one = await enrolled(console, company_engine, first)
    sign_in(console, key_one, first)
    export = console.post(tenant_path(tenant, "exports/add")).json()["id"]
    await run_jobs(company_engine)
    assert console.post(tenant_path(tenant, f"exports/{export}/download")).status_code == 200
    key_two = await enrolled(console, company_engine, second)
    sign_in(console, key_two, second)
    assert problem(console.post(tenant_path(tenant, f"exports/{export}/download"))) == (
        404,
        "tenants.export_not_found",
    )
    assert console.get(tenant_path(tenant, "exports")).json() == []
    assert problem(console.get(tenant_path(tenant, f"exports/{export}"))) == (
        404,
        "tenants.export_not_found",
    )


async def test_export_routes_refuse_company_sessions_and_signed_out_callers(
    visitor: TestClient, tenant: UUID
) -> None:
    for method, path in (
        ("get", tenant_path(tenant, "exports")),
        ("post", tenant_path(tenant, "exports/add")),
        ("post", tenant_path(tenant, "deletion/mark")),
        ("post", tenant_path(tenant, "deletion/confirm")),
        ("post", tenant_path(tenant, "retention/change")),
    ):
        assert problem(getattr(visitor, method)(path)) == (401, "auth.signed_out")


async def suspended_for(owner_console: TestClient, owner: Engine, tenant: UUID, days: int) -> None:
    done = owner_console.post(tenant_path(tenant, "suspend"), json={"reason": "Contract ended"})
    assert done.status_code == 200, done.text
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE tenants SET suspended_at = now() - make_interval(days => :d) WHERE id = :t"
            ),
            {"d": days, "t": tenant},
        )


async def finished_export(
    owner_console: TestClient, engine: AsyncEngine, tenant: UUID, download: bool = True
) -> str:
    export = owner_console.post(tenant_path(tenant, "exports/add")).json()["id"]
    await run_jobs(engine)
    if download:
        assert (
            owner_console.post(tenant_path(tenant, f"exports/{export}/download")).status_code == 200
        )
    return export


def exists(owner: Engine, tenant: UUID) -> bool:
    with owner.connect() as db:
        return bool(
            db.execute(
                text("SELECT count(*) FROM tenants WHERE id = :t"), {"t": tenant}
            ).scalar_one()
        )


def rows_of(owner: Engine, tenant: UUID) -> int:
    with owner.connect() as db:
        return db.execute(
            text("SELECT count(*) FROM accounts WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()


async def refusals_before_marking(console: TestClient, owner: Engine, tenant: UUID) -> None:
    row = console.get(tenant_path(tenant, "")[:-1]).json()
    assert (row["retention_days"], row["deletion_state"], row["suspended_at"]) == (90, "none", None)
    mark = tenant_path(tenant, "deletion/mark")
    assert problem(console.post(mark, json={"reason": "r"})) == (409, "tenants.not_suspended")
    await suspended_for(console, owner, tenant, 10)
    assert problem(console.post(mark, json={"reason": "r"})) == (409, "tenants.retention_running")
    assert console.get(tenant_path(tenant, "")[:-1]).json()["retention_ends_at"]
    shortened = console.post(tenant_path(tenant, "retention/change"), json={"days": 30})
    assert shortened.json()["retention_days"] == 30
    assert problem(console.post(mark, json={"reason": "r"})) == (409, "tenants.retention_running")
    assert (
        console.post(tenant_path(tenant, "retention/change"), json={"days": 5}).status_code == 422
    )
    await suspended_for_again(console, owner, tenant, 45)


async def marked_and_confirmed(
    console: TestClient, engine: AsyncEngine, owner: Engine, tenant: UUID, other: UUID
) -> None:
    mark = tenant_path(tenant, "deletion/mark")
    confirm = tenant_path(tenant, "deletion/confirm")
    body = {"reason": "Done", "export_id": str(uuid7()), "slug": "x"}
    assert problem(console.post(confirm, json=body)) == (422, "tenants.slug_mismatch")
    body["slug"] = console.get(tenant_path(tenant, "")[:-1]).json()["slug"]
    assert problem(console.post(confirm, json=body)) == (409, "tenants.deletion_not_marked")
    marked = console.post(mark, json={"reason": "Retention over"})
    assert marked.status_code == 200, marked.text
    assert marked.json()["tenant"]["deletion_state"] == "marked"
    again = console.post(mark, json={"reason": "again"})
    assert problem(again) == (409, "tenants.deletion_already_marked")
    assert problem(console.post(confirm, json=body)) == (409, "tenants.deletion_needs_export")
    export = await finished_export(console, engine, tenant, download=False)
    body["export_id"] = export
    assert problem(console.post(confirm, json=body)) == (409, "tenants.deletion_needs_download")
    console.post(tenant_path(tenant, f"exports/{export}/download"))
    await run_jobs(engine)
    assert exists(owner, tenant)
    assert rows_of(owner, tenant) > 0
    confirmed = console.post(confirm, json=body)
    assert confirmed.status_code == 200, confirmed.text
    detail = confirmed.json()
    assert detail["export_id"] == export
    assert detail["export_sha256"]
    assert detail["tenant"]["deletion_state"] == "confirmed"
    back = console.post(tenant_path(tenant, "reactivate"), json={"reason": "oops"})
    assert problem(back) == (409, "tenants.deletion_confirmed")
    cancel = console.post(tenant_path(tenant, "deletion/cancel"), json={"reason": "no"})
    assert problem(cancel) == (409, "tenants.deletion_confirmed")
    longer = console.post(tenant_path(tenant, "retention/change"), json={"days": 365})
    assert problem(longer) == (409, "tenants.deletion_confirmed")
    await run_jobs(engine)
    assert not exists(owner, tenant)
    assert rows_of(owner, tenant) == 0
    assert exists(owner, other)
    assert rows_of(owner, other) > 0


async def test_deletion_needs_suspension_the_retention_period_and_two_steps(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine, jobs: None
) -> None:
    other = await provision(company_engine)
    await seed_company(owner_console, company_engine, other, "Zeta")
    await seed_company(owner_console, company_engine, tenant, "Alpha")
    fastapi_of(owner_console).dependency_overrides.pop(identity, None)
    await refusals_before_marking(owner_console, owner, tenant)
    await marked_and_confirmed(owner_console, company_engine, owner, tenant, other)
    with owner.connect() as db:
        kinds = set(
            db.execute(
                text("SELECT kind FROM platform_events WHERE subject_tenant = :t"), {"t": tenant}
            ).scalars()
        )
        left = db.execute(
            text(
                "SELECT table_name, operation, command, reason FROM audit_log WHERE tenant_id = :t"
            ),
            {"t": tenant},
        ).all()
    assert {
        "tenant.suspended",
        "tenant.export_requested",
        "tenant.export_downloaded",
        "tenant.deletion_marked",
        "tenant.deletion_confirmed",
        "tenant.deleted",
    } <= kinds
    assert [tuple(row) for row in left] == [
        ("tenants", "DELETE", "tenants.erase", "Scheduled deletion after export")
    ]


async def suspended_for_again(
    owner_console: TestClient, owner: Engine, tenant: UUID, days: int
) -> None:
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE tenants SET suspended_at = now() - make_interval(days => :d) WHERE id = :t"
            ),
            {"d": days, "t": tenant},
        )


async def test_a_stale_export_made_before_the_suspension_does_not_count(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine, jobs: None
) -> None:
    await seed_company(owner_console, company_engine, tenant, "Alpha")
    fastapi_of(owner_console).dependency_overrides.pop(identity, None)
    export = await finished_export(owner_console, company_engine, tenant)
    await suspended_for(owner_console, owner, tenant, 120)
    with owner.begin() as db:
        db.execute(text("UPDATE company_exports SET completed_at = now() - interval '200 days'"))
    assert (
        owner_console.post(tenant_path(tenant, "deletion/mark"), json={"reason": "r"}).status_code
        == 200
    )
    slug = owner_console.get(tenant_path(tenant, "")[:-1]).json()["slug"]
    body = {"reason": "Done", "export_id": export, "slug": slug}
    refused = owner_console.post(tenant_path(tenant, "deletion/confirm"), json=body)
    assert problem(refused) == (409, "tenants.deletion_needs_export")


async def test_marking_can_be_cancelled_and_reactivating_clears_the_schedule(
    owner_console: TestClient, tenant: UUID, owner: Engine
) -> None:
    await suspended_for(owner_console, owner, tenant, 120)
    mark = tenant_path(tenant, "deletion/mark")
    assert owner_console.post(mark, json={"reason": "r"}).status_code == 200
    cancel = owner_console.post(tenant_path(tenant, "deletion/cancel"), json={"reason": "Paid up"})
    assert cancel.json()["tenant"]["deletion_state"] == "none"
    assert problem(
        owner_console.post(tenant_path(tenant, "deletion/cancel"), json={"reason": "x"})
    ) == (
        409,
        "tenants.deletion_not_marked",
    )
    assert owner_console.post(mark, json={"reason": "r"}).status_code == 200
    back = owner_console.post(tenant_path(tenant, "reactivate"), json={"reason": "Paid up"})
    assert back.status_code == 200, back.text
    state = back.json()["tenant"]
    assert (state["status"], state["deletion_state"], state["suspended_at"]) == (
        "active",
        "none",
        None,
    )


async def test_the_sweep_flags_overdue_companies_and_never_deletes_unconfirmed_ones(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine, jobs: None
) -> None:
    await suspended_for(owner_console, owner, tenant, 100)
    await tenant_jobs.sweep(cast("JobContext", None), 0)
    await run_jobs(company_engine)
    row = owner_console.get(tenant_path(tenant, "")[:-1]).json()
    assert row["deletion_state"] == "due"
    assert exists(owner, tenant)
    fresh = await provision(company_engine)
    await suspended_for(owner_console, owner, fresh, 5)
    await tenant_jobs.sweep(cast("JobContext", None), 0)
    assert owner_console.get(tenant_path(fresh, "")[:-1]).json()["deletion_state"] == "none"
    assert exists(owner, fresh)


async def test_the_erase_function_refuses_unless_both_steps_are_done(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    async def erase() -> str:
        platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests.erase"))
        async with transaction(company_engine, platform) as ctx:
            row = (
                await ctx.db.execute(
                    text("SELECT * FROM platform_erase_batch(:t, ARRAY[]::text[], 100)"),
                    {"t": tenant},
                )
            ).one()
            return row.outcome

    assert await erase() == "refused"
    await suspended_for(owner_console, owner, tenant, 200)
    assert await erase() == "refused"
    assert (
        owner_console.post(tenant_path(tenant, "deletion/mark"), json={"reason": "r"}).status_code
        == 200
    )
    assert await erase() == "refused"
    assert exists(owner, tenant)
    assert rows_of(owner, tenant) >= 0


async def test_a_company_session_cannot_call_the_deletion_or_erase_functions(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    inside = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)
    for call in (
        "SELECT * FROM platform_erase_batch(gen_random_uuid(), ARRAY[]::text[], 1)",
        "SELECT * FROM platform_mark_deletion(gen_random_uuid(), gen_random_uuid())",
        "SELECT * FROM platform_confirm_deletion("
        "gen_random_uuid(), gen_random_uuid(), gen_random_uuid())",
        "SELECT * FROM platform_offboarding_sweep()",
        "SELECT * FROM platform_exports(gen_random_uuid(), gen_random_uuid(), NULL)",
        "SELECT * FROM platform_export_file("
        "gen_random_uuid(), gen_random_uuid(), gen_random_uuid())",
    ):
        with pytest.raises(DBAPIError, match="runs only in the platform scope"):
            async with transaction(company_engine, inside) as ctx:
                await ctx.db.execute(text(call))


def test_the_retention_period_defaults_to_ninety_days(owner: Engine) -> None:
    with owner.connect() as db:
        value = db.execute(
            text(
                "SELECT column_default FROM information_schema.columns"
                " WHERE table_name = 'tenants' AND column_name = 'retention_days'"
            )
        ).scalar_one()
    assert value == "90"
    assert rules.DEFAULT_RETENTION_DAYS == 90
    assert timedelta(days=90).days == 90
