import asyncio
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid7

import httpx2
import pytest
import stamina
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import act_as, problem, served
from tests.conftest import provision, run_jobs
from titlecrm.core import database
from titlecrm.core import jobs as core_jobs
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.models import Schedule
from titlecrm.core.schedules import dispatch_due
from titlecrm.infrastructure import http_client
from titlecrm.modules.counties import jobs as county_jobs
from titlecrm.modules.counties import service
from titlecrm.modules.counties.models import CountyLink
from titlecrm.modules.counties.rules import LinkHealth
from titlecrm.modules.counties.schemas import CountyCreate, LinkCreate

__all__ = ["served"]
COUNTIES = "/api/counties"
VIEW = "counties.view"
MANAGE = "counties.manage"
BAD = "permissions.missing"


def county(http: TestClient, name: str = "Cambria", state: str = "PA") -> dict[str, Any]:
    made = http.post(f"{COUNTIES}/add", json={"state": state, "name": name})
    assert made.status_code == 201
    return made.json()


def link(http: TestClient, county_id: str, kind: str, url: str | None) -> dict[str, Any]:
    made = http.post(f"{COUNTIES}/{county_id}/links/add", json={"kind": kind, "url": url})
    assert made.status_code == 201
    return made.json()


def test_the_admin_role_holds_both_capabilities(owner: Engine) -> None:
    with owner.connect() as db:
        keys = db.execute(
            text("SELECT key FROM capabilities WHERE 'admin' = ANY(default_roles)")
        ).scalars()
        assert {VIEW, MANAGE} <= set(keys)


def test_counties_are_added_listed_changed_and_removed(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    first = http.post(
        f"{COUNTIES}/add",
        json={"state": "PA", "name": "Cambria", "fips": "42021", "index_start_year": 1994},
    )
    assert first.status_code == 201
    body = first.json()
    assert (body["state"], body["fips"], body["index_start_year"], body["links"]) == (
        "PA",
        "42021",
        1994,
        [],
    )
    county(http, "Allegheny")
    county(http, "Harris", "TX")
    assert [(row["state"], row["name"]) for row in http.get(COUNTIES).json()] == [
        ("PA", "Allegheny"),
        ("PA", "Cambria"),
        ("TX", "Harris"),
    ]
    changed = http.post(
        f"{COUNTIES}/{body['id']}/change", json={"notes": "Index from 1994", "name": "Cambria Co"}
    )
    assert (changed.json()["name"], changed.json()["notes"]) == ("Cambria Co", "Index from 1994")
    listed = {row["id"]: row for row in http.get(COUNTIES).json()}
    assert listed[body["id"]]["notes"] == "Index from 1994"
    assert http.post(f"{COUNTIES}/{body['id']}/remove").status_code == 204
    assert body["id"] not in {row["id"] for row in http.get(COUNTIES).json()}
    assert problem(http.post(f"{COUNTIES}/{body['id']}/remove")) == (404, "counties.not_found")


def test_a_county_is_unique_by_state_and_name_and_input_is_checked(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    county(http)
    again = http.post(f"{COUNTIES}/add", json={"state": "PA", "name": "Cambria"})
    assert problem(again) == (409, "counties.exists")
    assert http.post(f"{COUNTIES}/add", json={"state": "TX", "name": "Cambria"}).status_code == 201
    other = county(http, "Luzerne")
    clash = http.post(f"{COUNTIES}/{other['id']}/change", json={"name": "Cambria"})
    assert problem(clash) == (409, "counties.exists")
    for wrong in (
        {"state": "Pennsylvania", "name": "x"},
        {"state": "PA", "name": ""},
        {"state": "PA", "name": "x", "fips": "12"},
        {"state": "PA", "name": "x", "index_start_year": 12},
        {"state": "PA", "name": "x\u0000"},
    ):
        assert http.post(f"{COUNTIES}/add", json=wrong).status_code == 422


def test_links_are_one_per_kind_and_a_new_address_resets_the_result(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    cambria = county(http)
    made = link(http, cambria["id"], "recorder", "records.example.gov/search")
    assert (made["kind"], made["last_status"], made["last_checked_at"]) == (
        "recorder",
        "unchecked",
        None,
    )
    again = http.post(
        f"{COUNTIES}/{cambria['id']}/links/add", json={"kind": "recorder", "url": "x.example"}
    )
    assert problem(again) == (409, "counties.link_exists")
    link(http, cambria["id"], "tax", None)
    listed = http.get(f"{COUNTIES}/{cambria['id']}/links").json()
    assert [row["kind"] for row in listed] == ["recorder", "tax"]
    changed = http.post(
        f"{COUNTIES}/{cambria['id']}/links/{made['id']}/change", json={"url": "new.example.gov"}
    )
    assert changed.json()["url"] == "new.example.gov"
    elsewhere = county(http, "Luzerne")
    missing = http.post(
        f"{COUNTIES}/{elsewhere['id']}/links/{made['id']}/change", json={"url": "a.example"}
    )
    assert problem(missing) == (404, "counties.link_not_found")
    assert http.post(f"{COUNTIES}/{cambria['id']}/links/{made['id']}/remove").status_code == 204
    assert problem(http.post(f"{COUNTIES}/{cambria['id']}/links/{made['id']}/remove")) == (
        404,
        "counties.link_not_found",
    )
    nobody = uuid7()
    assert problem(http.post(f"{COUNTIES}/{nobody}/links/add", json={"kind": "tax"})) == (
        404,
        "counties.not_found",
    )
    assert (
        http.post(f"{COUNTIES}/{cambria['id']}/links/add", json={"kind": "Bad Kind"}).status_code
        == 422
    )


def test_removing_a_county_removes_its_links(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    cambria = county(http)
    link(http, cambria["id"], "recorder", "a.example.gov")
    http.post(f"{COUNTIES}/{cambria['id']}/remove")
    with owner.connect() as db:
        left = db.execute(
            text("SELECT count(*) FROM county_links WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()
    assert left == 0


async def test_every_route_needs_its_capability(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    some = uuid7()
    reads = (COUNTIES, f"{COUNTIES}/{some}/links", "/api/link-checks")
    writes = (
        (f"{COUNTIES}/add", {"state": "PA", "name": "X"}),
        (f"{COUNTIES}/{some}/change", {"notes": "x"}),
        (f"{COUNTIES}/{some}/remove", None),
        (f"{COUNTIES}/{some}/links/add", {"kind": "tax"}),
        (f"{COUNTIES}/{some}/links/{some}/change", {"url": "a.example"}),
        (f"{COUNTIES}/{some}/links/{some}/remove", None),
        ("/api/link-checks/run", None),
    )
    act_as(app, tenant)
    for path in reads:
        assert problem(http.get(path)) == (403, BAD)
    for path, body in writes:
        assert problem(http.post(path, json=body)) == (403, BAD)
    act_as(app, tenant, VIEW)
    for path, body in writes:
        assert problem(http.post(path, json=body)) == (403, BAD)
    act_as(app, tenant, MANAGE)
    for path in reads:
        assert problem(http.get(path)) == (403, BAD)


def test_one_company_never_sees_anothers_counties(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    mine = county(http)
    link(http, mine["id"], "recorder", "a.example.gov")
    rival = asyncio.run(provision_other())
    act_as(app, rival, VIEW, MANAGE)
    assert http.get(COUNTIES).json() == []
    assert problem(http.get(f"{COUNTIES}/{mine['id']}/links")) == (404, "counties.not_found")
    assert problem(http.post(f"{COUNTIES}/{mine['id']}/remove")) == (404, "counties.not_found")
    assert http.get("/api/link-checks").json()["counts"][0]["count"] == 0
    assert county(http)["name"] == "Cambria"
    act_as(app, tenant, VIEW)
    assert len(http.get(COUNTIES).json()) == 1


async def provision_other() -> UUID:
    engine = database.create_engine(settings().database_url.get_secret_value())
    try:
        return await provision(engine)
    finally:
        await engine.dispose()


def handler(request: httpx2.Request) -> httpx2.Response:
    path = request.url.path
    pages: dict[str, tuple[int, str, dict[str, str]]] = {
        "/ok": (200, "<html>Search records</html>", {}),
        "/home": (200, "<html>Home</html>", {}),
        "/gone": (404, "", {}),
        "/error": (500, "", {}),
        "/old": (301, "", {"Location": "https://new.example.org/home"}),
        "/inner": (302, "", {"Location": "/ok"}),
        "/secret": (403, "", {}),
        "/portal": (200, '<form><input type="password"></form>', {}),
    }
    if path not in pages:
        raise httpx2.ConnectError("name not resolved", request=request)
    status, text_, headers = pages[path]
    return httpx2.Response(status, text=text_, headers=headers)


@pytest.fixture
def stub(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    stamina.set_testing(True, attempts=1)


async def add(engine: AsyncEngine, ctx: RequestContext, links: dict[str, str | None]) -> None:
    async with transaction(engine, ctx) as scoped:
        made = await service.add_county(scoped, CountyCreate(state="PA", name=uuid7().hex[:12]))
        for kind, url in links.items():
            await service.add_link(scoped, made.id, LinkCreate(kind=kind, url=url))


async def results(engine: AsyncEngine, ctx: RequestContext) -> dict[str, CountyLink]:
    async with transaction(engine, ctx, read_only=True) as scoped:
        rows = await scoped.db.scalars(select(CountyLink))
        return {row.kind: row for row in rows}


@pytest.fixture
def admin(tenant: UUID) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(uuid7()),
        tenant_id=tenant,
        capabilities=frozenset({VIEW, MANAGE}),
    )


async def test_the_job_checks_each_link_and_records_what_it_found(
    company_engine: AsyncEngine, admin: RequestContext, jobs: None, stub: None
) -> None:
    await add(
        company_engine,
        admin,
        {
            "recorder": "https://records.example.gov/ok",
            "assessor": "records.example.gov/gone",
            "tax": "https://records.example.gov/error",
            "court": "https://old.example.org/old",
            "deed": "https://records.example.gov/secret",
            "plat": "https://records.example.gov/portal",
            "survey": "https://nowhere.invalid/x",
            "inner": "https://records.example.gov/inner",
            "empty": None,
        },
    )
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    await run_jobs(company_engine)
    found = await results(company_engine, admin)
    assert {kind: row.last_status for kind, row in found.items()} == {
        "recorder": LinkHealth.OK,
        "assessor": LinkHealth.BROKEN,
        "tax": LinkHealth.BROKEN,
        "court": LinkHealth.MOVED,
        "deed": LinkHealth.LOGIN_REQUIRED,
        "plat": LinkHealth.LOGIN_REQUIRED,
        "survey": LinkHealth.BROKEN,
        "inner": LinkHealth.OK,
        "empty": LinkHealth.UNCHECKED,
    }
    assert found["recorder"].last_checked_at is not None
    assert found["recorder"].last_ms is not None
    assert found["recorder"].last_error is None
    assert "404" in (found["assessor"].last_error or "")
    assert "new.example.org" in (found["court"].last_error or "")
    assert found["empty"].last_checked_at is None


async def test_a_link_keeps_its_since_time_until_its_status_changes(
    company_engine: AsyncEngine, admin: RequestContext, jobs: None, stub: None
) -> None:
    await add(company_engine, admin, {"recorder": "https://records.example.gov/gone"})
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    await run_jobs(company_engine)
    first = (await results(company_engine, admin))["recorder"].status_since_at
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    await run_jobs(company_engine)
    again = (await results(company_engine, admin))["recorder"]
    assert first is not None
    assert again.status_since_at == first
    assert again.last_checked_at is not None
    assert again.last_checked_at > first


async def test_the_summary_counts_by_status_and_lists_the_failing_links(
    served: tuple[FastAPI, TestClient],
    company_engine: AsyncEngine,
    admin: RequestContext,
    jobs: None,
    stub: None,
) -> None:
    await add(
        company_engine,
        admin,
        {"recorder": "records.example.gov/ok", "tax": "records.example.gov/gone", "x": None},
    )
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    await run_jobs(company_engine)
    app, http = served
    assert admin.tenant_id is not None
    act_as(app, admin.tenant_id, VIEW)
    summary = http.get("/api/link-checks").json()
    counts = {row["status"]: row["count"] for row in summary["counts"]}
    assert counts == {
        "unchecked": 1,
        "ok": 1,
        "broken": 1,
        "moved": 0,
        "login_required": 0,
        "slow": 0,
    }
    assert [(row["kind"], row["last_status"], row["state"]) for row in summary["failing"]] == [
        ("tax", "broken", "PA")
    ]
    assert summary["last_checked_at"] is not None


async def test_a_link_check_is_queued_once_while_one_waits(
    company_engine: AsyncEngine, admin: RequestContext, owner: Engine, jobs: None, stub: None
) -> None:
    for _ in range(2):
        async with transaction(company_engine, admin) as scoped:
            await service.run_link_check(scoped)
    with owner.connect() as db:
        waiting = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs WHERE"
                " task_name = 'counties.check_links' AND status = 'todo'"
                " AND args ->> 'tenant_id' = :t"
            ),
            {"t": str(admin.tenant_id)},
        ).scalar_one()
    assert waiting == 1
    await run_jobs(company_engine)


async def test_adding_a_link_puts_the_company_on_the_nightly_schedule_once(
    company_engine: AsyncEngine, admin: RequestContext, owner: Engine, jobs: None, stub: None
) -> None:
    await add(company_engine, admin, {"recorder": "a.example.gov", "tax": "b.example.gov"})
    async with transaction(company_engine, admin, read_only=True) as scoped:
        rows = (
            await scoped.db.scalars(select(Schedule).where(Schedule.job == "counties.check_links"))
        ).all()
    assert [(row.job, row.time_zone) for row in rows] == [
        ("counties.check_links", "America/New_York")
    ]
    await dispatch_due(company_engine, datetime.now(UTC))
    with owner.connect() as db:
        queued = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = 'counties.check_links' AND args ->> 'tenant_id' = :t"
            ),
            {"t": str(admin.tenant_id)},
        ).scalar_one()
    assert queued == 1
    await run_jobs(company_engine)


async def test_no_more_than_the_limit_run_against_one_host_at_once() -> None:
    running = 0
    peak = 0

    async def slow(request: httpx2.Request) -> httpx2.Response:
        nonlocal running, peak
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.05)
        running -= 1
        return httpx2.Response(200, text="ok")

    http_client.TRANSPORT = httpx2.MockTransport(slow)
    try:
        urls = [f"https://one.example.gov/{n}" for n in range(8)]
        urls += [f"https://two.example.gov/{n}" for n in range(8)]
        answers = await http_client.check(urls, per_host=2)
    finally:
        http_client.TRANSPORT = None
    assert len(answers) == 16
    assert all(answer.status == 200 for answer in answers.values())
    assert peak == 4


async def test_the_checker_refuses_to_run_inside_a_transaction(
    company_engine: AsyncEngine, admin: RequestContext
) -> None:
    async with transaction(company_engine, admin):
        with pytest.raises(RuntimeError, match="transaction open"):
            await http_client.check(["https://a.example.gov"])


@pytest.mark.parametrize(
    "url",
    [
        "javascript:alert(1)",
        "JaVaScript:alert(1)",
        "data:text/html,hi",
        "file:///etc/passwd",
        "ftp://records.example.gov/x",
        "http://",
        "https:///path",
        "http://a.example:0/",
        "http://a.example:99999/",
        "http://a.example:abc/",
        "http://a..example/",
        "http://[::1/",
        "https://exa mple.gov/",
        "https://records.example.gov/a b",
        "https://" + "a" * 64 + ".example/",
        "https://records.example.gov/" + "a" * 2000,
        "   ",
        "records.example.gov\x7f",
    ],
)
def test_a_saved_address_must_be_a_web_link(
    url: str, served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    cambria = county(http)
    path = f"{COUNTIES}/{cambria['id']}/links"
    assert http.post(f"{path}/add", json={"kind": "tax", "url": url}).status_code == 422
    made = link(http, cambria["id"], "recorder", "records.example.gov")
    assert http.post(f"{path}/{made['id']}/change", json={"url": url}).status_code == 422


@pytest.mark.parametrize(
    "url",
    [
        "records.example.gov",
        "http://records.example.gov/search?q=1",
        "https://records.example.gov:8443/x",
        "records.example.gov:8080/x",
        "https://93.184.215.14/",
        "https://[2001:db8::1]:443/",
        "  https://records.example.gov  ",
        "https://bücher.example/",
    ],
)
def test_ordinary_web_links_are_accepted(
    url: str, served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    cambria = county(http)
    made = link(http, cambria["id"], "recorder", url)
    assert made["url"] == url.strip()


def test_county_names_are_unique_ignoring_case_and_spacing(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    first = county(http, "Cambria")
    for twin in ("cambria", "CAMBRIA ", "  Cambria", "cAmBrIa"):
        assert problem(http.post(f"{COUNTIES}/add", json={"state": "PA", "name": twin})) == (
            409,
            "counties.exists",
        )
    assert http.post(f"{COUNTIES}/add", json={"state": "TX", "name": "cambria"}).status_code == 201
    spaced = http.post(f"{COUNTIES}/add", json={"state": "PA", "name": "  St   Marys "})
    assert spaced.json()["name"] == "St Marys"
    assert problem(http.post(f"{COUNTIES}/add", json={"state": "PA", "name": "st marys"})) == (
        409,
        "counties.exists",
    )
    other = county(http, "Luzerne")
    clash = http.post(f"{COUNTIES}/{other['id']}/change", json={"name": " CAMBRIA"})
    assert problem(clash) == (409, "counties.exists")
    same = http.post(f"{COUNTIES}/{first['id']}/change", json={"name": "CAMBRIA"})
    assert (same.status_code, same.json()["name"]) == (200, "CAMBRIA")
    assert http.post(f"{COUNTIES}/add", json={"state": "PA", "name": "   "}).status_code == 422


def test_a_company_cannot_hold_more_links_than_the_cap(
    served: tuple[FastAPI, TestClient], tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    app, http = served
    act_as(app, tenant, VIEW, MANAGE)
    monkeypatch.setattr(service, "MAX_LINKS", 3)
    cambria = county(http)
    for kind in ("a", "b", "c"):
        link(http, cambria["id"], kind, "records.example.gov")
    full = http.post(
        f"{COUNTIES}/{cambria['id']}/links/add", json={"kind": "d", "url": "records.example.gov"}
    )
    assert problem(full) == (422, "counties.too_many_links")
    first = http.get(f"{COUNTIES}/{cambria['id']}/links").json()[0]
    changed = http.post(
        f"{COUNTIES}/{cambria['id']}/links/{first['id']}/change", json={"url": "x.example.gov"}
    )
    assert changed.status_code == 200
    http.post(f"{COUNTIES}/{cambria['id']}/links/{first['id']}/remove")
    assert (
        http.post(
            f"{COUNTIES}/{cambria['id']}/links/add",
            json={"kind": "d", "url": "records.example.gov"},
        ).status_code
        == 201
    )


@pytest.mark.usefixtures("jobs", "stub")
async def test_results_are_written_in_batches(
    company_engine: AsyncEngine,
    admin: RequestContext,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await add(
        company_engine,
        admin,
        {f"k{n}": f"https://records.example.gov/{'ok' if n % 2 else 'gone'}" for n in range(5)},
    )
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE schedules SET next_run_at = now() + interval '1 day' WHERE tenant_id = :t"
            ),
            {"t": admin.tenant_id},
        )
    opened: list[bool] = []
    real = core_jobs.transaction

    def counting(*args: Any, **kwargs: Any) -> Any:
        if (
            args[1].actor == SystemActor("counties.check_links")
            and args[1].tenant_id == admin.tenant_id
        ):
            opened.append(not kwargs.get("read_only", False))
        return real(*args, **kwargs)

    monkeypatch.setattr(county_jobs, "BATCH", 2)
    monkeypatch.setattr(core_jobs, "transaction", counting)
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    await run_jobs(company_engine)
    found = await results(company_engine, admin)
    assert all(row.last_checked_at is not None for row in found.values())
    assert sum(opened) == 3


async def test_a_manual_check_is_skipped_while_one_is_running(
    company_engine: AsyncEngine, admin: RequestContext, owner: Engine, jobs: None, stub: None
) -> None:
    running = text(
        "INSERT INTO procrastinate.procrastinate_jobs (queue_name, task_name, args, status)"
        " VALUES ('default', 'counties.check_links',"
        " jsonb_build_object('tenant_id', CAST(:t AS text)), 'doing') RETURNING id"
    )
    with owner.begin() as db:
        job = db.execute(running, {"t": str(admin.tenant_id)}).scalar_one()
    try:
        async with transaction(company_engine, admin) as scoped:
            await service.run_link_check(scoped)
        with owner.connect() as db:
            waiting = db.execute(
                text(
                    "SELECT count(*) FROM procrastinate.procrastinate_jobs WHERE"
                    " task_name = 'counties.check_links' AND status = 'todo'"
                    " AND args ->> 'tenant_id' = :t"
                ),
                {"t": str(admin.tenant_id)},
            ).scalar_one()
        assert waiting == 0
    finally:
        with owner.begin() as db:
            db.execute(
                text("DELETE FROM procrastinate.procrastinate_jobs WHERE id = :id"), {"id": job}
            )
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    with owner.connect() as db:
        waiting = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs WHERE"
                " task_name = 'counties.check_links' AND status = 'todo'"
                " AND args ->> 'tenant_id' = :t"
            ),
            {"t": str(admin.tenant_id)},
        ).scalar_one()
    assert waiting == 1
    await run_jobs(company_engine)


async def test_one_bad_address_already_on_file_does_not_stop_the_check(
    company_engine: AsyncEngine,
    admin: RequestContext,
    owner: Engine,
    jobs: None,
    stub: None,
) -> None:
    await add(
        company_engine,
        admin,
        {"good": "https://records.example.gov/ok", "bad": "https://records.example.gov/gone"},
    )
    with owner.begin() as db:
        db.execute(
            text("UPDATE county_links SET url = 'http://a.example:99999/' WHERE kind = 'bad'")
        )
    async with transaction(company_engine, admin) as scoped:
        await service.run_link_check(scoped)
    await run_jobs(company_engine)
    found = await results(company_engine, admin)
    assert found["good"].last_status is LinkHealth.OK
    assert found["bad"].last_status is LinkHealth.BROKEN
    assert found["bad"].last_error
