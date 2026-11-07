from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision, run_jobs
from tests.core.test_dependencies import serve
from tests.leads import test_leads as lead_tests
from tests.orders import test_orders as order_tests
from tests.permissions.conftest import company, join_role, person
from tests.permissions.test_resolver import custom_role
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.jobs import Work
from titlecrm.infrastructure import email, http_client
from titlecrm.main import create_app
from titlecrm.modules.auth.models import AccountStatus
from titlecrm.modules.counties import jobs as county_jobs
from titlecrm.modules.counties import service as county_service
from titlecrm.modules.counties.schemas import CountyCreate, LinkCreate
from titlecrm.modules.notifications import jobs
from titlecrm.modules.notifications.delivery import Notice, notify
from titlecrm.modules.notifications.models import Notification, OutgoingEmail
from titlecrm.modules.notifications.rules import Kind
from titlecrm.modules.permissions.models import BuiltinRole, RoleMember

BASE = "/api/notifications"
OWN = "notifications.own"
NOTICE = Notice("Two leads", "They need a call.", "/leads", "k1")


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


@pytest.fixture(autouse=True)
def configured(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    email.OUTBOX.clear()
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    yield
    settings.cache_clear()


def acting(served: tuple[FastAPI, TestClient], tenant: UUID, who: UUID, *caps: str) -> TestClient:
    app, http = served
    found = Identity(tenant, UserActor(who), frozenset(caps or (OWN,)))
    app.dependency_overrides[identity] = lambda: found
    return http


def system(tenant: UUID) -> RequestContext:
    return RequestContext(scope=Scope.TENANT, actor=SystemActor("tests.notify"), tenant_id=tenant)


def work(engine: AsyncEngine, tenant: UUID, name: str = "notifications.send_email") -> Work:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor(name), tenant_id=tenant)
    return Work(ctx, engine)


async def send(
    engine: AsyncEngine, tenant: UUID, kind: Kind, to: list[UUID], notice: Notice = NOTICE
) -> int:
    async with transaction(engine, system(tenant)) as ctx:
        return await notify(ctx, to, kind, notice)


async def stored(engine: AsyncEngine, tenant: UUID, model: Any) -> list[Any]:
    async with transaction(engine, system(tenant), read_only=True) as ctx:
        return list(await ctx.db.scalars(select(model).order_by(model.created_at, model.id)))


def jobs_waiting(owner: Engine, tenant: UUID, name: str) -> int:
    with owner.connect() as db:
        return db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = :n AND args ->> 'tenant_id' = :t"
            ),
            {"n": name, "t": str(tenant)},
        ).scalar_one()


async def test_a_notice_reaches_the_inbox_and_the_email_outbox_by_default(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await person(company_engine, tenant)
    assert await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [who]) == 1
    [row] = await stored(company_engine, tenant, Notification)
    [mail] = await stored(company_engine, tenant, OutgoingEmail)
    assert (row.account_id, row.title, row.link, row.read_at) == (who, "Two leads", "/leads", None)
    assert mail.to_address.endswith("@acme.example")
    assert mail.body.endswith(f"{settings().app_base_url}/leads\n")
    assert jobs_waiting(owner, tenant, "notifications.send_email") == 1


async def test_preferences_switch_each_channel_off_per_person(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    quiet = await person(company_engine, tenant)
    mailed = await person(company_engine, tenant)
    normal = await person(company_engine, tenant)
    off = {"items": [{"kind": "lead_follow_up", "in_app": False, "email": False}]}
    only_mail = {"items": [{"kind": "lead_follow_up", "in_app": False, "email": True}]}
    assert (
        acting(served, tenant, quiet).post(f"{BASE}/preferences/change", json=off).status_code
        == 200
    )
    assert (
        acting(served, tenant, mailed)
        .post(f"{BASE}/preferences/change", json=only_mail)
        .status_code
        == 200
    )
    await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [quiet, mailed, normal])
    inbox = await stored(company_engine, tenant, Notification)
    outbox = await stored(company_engine, tenant, OutgoingEmail)
    assert [row.account_id for row in inbox] == [normal]
    assert sorted(row.account_id for row in outbox) == sorted([mailed, normal])


async def test_a_company_default_off_kind_sends_no_email_until_chosen(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await send(company_engine, tenant, Kind.ORDER_BREACHED, [who])
    assert len(await stored(company_engine, tenant, OutgoingEmail)) == 0
    http = acting(served, tenant, who)
    shown = {p["kind"]: (p["in_app"], p["email"]) for p in http.get(f"{BASE}/preferences").json()}
    assert shown == {
        "link_check_failed": (True, False),
        "order_breached": (True, False),
        "lead_follow_up": (True, True),
        "security_alert": (True, True),
    }
    body = {"items": [{"kind": "order_breached", "in_app": True, "email": True}]}
    assert http.post(f"{BASE}/preferences/change", json=body).status_code == 200
    await send(
        company_engine, tenant, Kind.ORDER_BREACHED, [who], Notice("Late", "Late", None, "k2")
    )
    assert len(await stored(company_engine, tenant, OutgoingEmail)) == 1


async def test_the_same_dedupe_key_notifies_a_person_once(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await person(company_engine, tenant)
    assert await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [who]) == 1
    assert await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [who]) == 0
    assert len(await stored(company_engine, tenant, Notification)) == 1
    assert len(await stored(company_engine, tenant, OutgoingEmail)) == 1
    assert jobs_waiting(owner, tenant, "notifications.send_email") == 1


async def test_an_unknown_or_disabled_recipient_is_skipped(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    gone = await person(company_engine, tenant, AccountStatus.DISABLED)
    assert await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [gone, uuid7()]) == 0
    assert await stored(company_engine, tenant, Notification) == []


async def test_a_retried_send_job_sends_once_under_one_key(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [who])
    [mail] = await stored(company_engine, tenant, OutgoingEmail)
    await jobs.send_email(work(company_engine, tenant), mail.id)
    await jobs.send_email(work(company_engine, tenant), mail.id)
    [message] = list(email.OUTBOX)
    assert (message.to, message.subject, message.key) == (
        mail.to_address,
        "Two leads",
        f"notification-email/{mail.id}",
    )
    [sent] = await stored(company_engine, tenant, OutgoingEmail)
    assert sent.sent_at is not None
    assert sent.provider_id == f"console:notification-email/{mail.id}"


async def test_a_provider_failure_leaves_the_row_unsent_and_the_retry_reuses_the_key(
    company_engine: AsyncEngine, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    who = await person(company_engine, tenant)
    await send(company_engine, tenant, Kind.LEAD_FOLLOW_UP, [who])
    [mail] = await stored(company_engine, tenant, OutgoingEmail)
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_EMAIL_FROM", "Title CRM <no-reply@titlecrm.example>")
    monkeypatch.setenv("TITLECRM_RESEND_API_KEY", "re_secret")
    settings.cache_clear()
    seen: list[httpx2.Request] = []

    def flaky(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(500 if len(seen) == 1 else 200, json={"id": "re_1"})

    monkeypatch.setattr(email, "TRANSPORT", httpx2.MockTransport(flaky))
    with pytest.raises(httpx2.HTTPStatusError):
        await jobs.send_email(work(company_engine, tenant), mail.id)
    assert (await stored(company_engine, tenant, OutgoingEmail))[0].sent_at is None
    await jobs.send_email(work(company_engine, tenant), mail.id)
    await jobs.send_email(work(company_engine, tenant), mail.id)
    assert len(seen) == 2
    assert seen[0].headers["idempotency-key"] == seen[1].headers["idempotency-key"]
    assert (await stored(company_engine, tenant, OutgoingEmail))[0].provider_id == "re_1"
    settings.cache_clear()


async def test_unread_counts_follow_reading_one_and_all(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    for n in range(3):
        await send(
            company_engine, tenant, Kind.ORDER_BREACHED, [who], Notice(f"N{n}", "b", None, f"k{n}")
        )
    http = acting(served, tenant, who)
    page = http.get(BASE).json()
    assert page["unread_count"] == 3
    assert [item["title"] for item in page["items"]] == ["N2", "N1", "N0"]
    assert http.get(f"{BASE}/unread-count").json() == {"count": 3}
    first = page["items"][0]["id"]
    read = http.post(f"{BASE}/{first}/read")
    assert read.status_code == 200
    assert read.json()["read_at"] is not None
    stamp = read.json()["read_at"]
    assert http.post(f"{BASE}/{first}/read").json()["read_at"] == stamp
    assert http.get(f"{BASE}/unread-count").json() == {"count": 2}
    assert len(http.get(BASE, params={"unread_only": "true"}).json()["items"]) == 2
    assert http.post(f"{BASE}/read-all").json() == {"updated": 2}
    assert http.post(f"{BASE}/read-all").json() == {"updated": 0}
    assert http.get(f"{BASE}/unread-count").json() == {"count": 0}


async def test_the_list_pages_by_cursor(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    for n in range(5):
        await send(
            company_engine, tenant, Kind.ORDER_BREACHED, [who], Notice(f"N{n}", "b", None, f"k{n}")
        )
    http = acting(served, tenant, who)
    first = http.get(BASE, params={"limit": 2}).json()
    assert [i["title"] for i in first["items"]] == ["N4", "N3"]
    cursor = {
        "limit": 2,
        "before_at": first["next_before_at"],
        "before_id": first["next_before_id"],
    }
    second = http.get(BASE, params=cursor).json()
    assert [i["title"] for i in second["items"]] == ["N2", "N1"]
    cursor = {
        "limit": 2,
        "before_at": second["next_before_at"],
        "before_id": second["next_before_id"],
    }
    last = http.get(BASE, params=cursor).json()
    assert ([i["title"] for i in last["items"]], last["next_before_id"]) == (["N0"], None)
    assert http.get(BASE, params={"before_id": str(uuid7())}).status_code == 422


async def test_nobody_reads_or_changes_another_persons_notifications(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    mine, theirs = await person(company_engine, tenant), await person(company_engine, tenant)
    await send(company_engine, tenant, Kind.ORDER_BREACHED, [theirs])
    [row] = await stored(company_engine, tenant, Notification)
    http = acting(served, tenant, mine)
    assert http.get(BASE).json()["items"] == []
    assert http.get(f"{BASE}/unread-count").json() == {"count": 0}
    assert problem(http.post(f"{BASE}/{row.id}/read")) == (404, "notifications.not_found")
    assert http.post(f"{BASE}/read-all").json() == {"updated": 0}
    assert (await stored(company_engine, tenant, Notification))[0].read_at is None
    assert acting(served, tenant, theirs).get(f"{BASE}/unread-count").json() == {"count": 1}


async def test_another_company_sees_nothing_and_cannot_reach_a_row(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await send(company_engine, tenant, Kind.ORDER_BREACHED, [who])
    [row] = await stored(company_engine, tenant, Notification)
    rival = await provision(company_engine)
    stranger = await person(company_engine, rival)
    http = acting(served, rival, stranger)
    assert http.get(BASE).json()["items"] == []
    assert problem(http.post(f"{BASE}/{row.id}/read")) == (404, "notifications.not_found")
    assert await stored(company_engine, rival, Notification) == []
    assert await stored(company_engine, rival, OutgoingEmail) == []


async def test_every_route_needs_the_own_permission(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    http = acting(served, tenant, who, "orders.view")
    assert problem(http.get(BASE)) == (403, "permissions.missing")
    assert problem(http.get(f"{BASE}/unread-count")) == (403, "permissions.missing")
    assert problem(http.get(f"{BASE}/preferences")) == (403, "permissions.missing")
    assert problem(http.post(f"{BASE}/read-all")) == (403, "permissions.missing")
    body = {"items": [{"kind": "order_breached", "in_app": True, "email": True}]}
    assert problem(http.post(f"{BASE}/preferences/change", json=body)) == (
        403,
        "permissions.missing",
    )


async def test_preference_changes_are_validated_and_replace_the_earlier_choice(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = acting(served, tenant, await person(company_engine, tenant))
    twice = {
        "items": [
            {"kind": "order_breached", "in_app": True, "email": True},
            {"kind": "order_breached", "in_app": False, "email": False},
        ]
    }
    shown = http.post(f"{BASE}/preferences/change", json=twice).json()
    assert {p["kind"]: (p["in_app"], p["email"]) for p in shown}["order_breached"] == (False, False)
    unknown = {"items": [{"kind": "nope", "in_app": True, "email": True}]}
    assert http.post(f"{BASE}/preferences/change", json=unknown).status_code == 422
    for email_on in (True, False):
        body = {"items": [{"kind": "order_breached", "in_app": True, "email": email_on}]}
        shown = http.post(f"{BASE}/preferences/change", json=body).json()
        assert {p["kind"]: p["email"] for p in shown}["order_breached"] is email_on


def test_the_capability_goes_to_every_built_in_role(owner: Engine) -> None:
    with owner.connect() as db:
        roles = db.execute(
            text("SELECT default_roles FROM capabilities WHERE key = :k"), {"k": OWN}
        ).scalar_one()
    assert sorted(roles) == ["admin", "lead", "staff"]


async def test_broken_links_found_by_the_check_notify_the_county_managers(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    manager = await person(company_engine, tenant)
    await join_role(company_engine, tenant, manager, BuiltinRole.ADMIN)
    bystander = await person(company_engine, tenant)
    await join_role(company_engine, tenant, bystander, BuiltinRole.STAFF)
    admin = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(manager),
        tenant_id=tenant,
        capabilities=frozenset({"counties.manage", "counties.view"}),
    )
    async with transaction(company_engine, admin) as ctx:
        made = await county_service.add_county(ctx, CountyCreate(state="PA", name="Cambria"))
        for kind in ("recorder", "tax"):
            await county_service.add_link(ctx, made.id, LinkCreate(kind=kind, url="a.example.gov"))
    since = datetime.now(UTC) - timedelta(minutes=5)
    async with transaction(company_engine, admin) as ctx:
        await ctx.db.execute(
            text(
                "UPDATE county_links SET last_status = 'broken', status_since_at = now()"
                " WHERE kind = 'recorder'"
            )
        )
    await jobs.announce_broken_links(work(company_engine, tenant), since)
    await jobs.announce_broken_links(work(company_engine, tenant), since)
    [row] = await stored(company_engine, tenant, Notification)
    assert (row.account_id, row.kind, row.link) == (manager, Kind.LINK_CHECK_FAILED, "/linkcheck")
    assert row.title == "1 county link not working"
    assert "Cambria, PA" in row.body
    later = datetime.now(UTC) + timedelta(minutes=5)
    await jobs.announce_broken_links(work(company_engine, tenant), later)
    assert len(await stored(company_engine, tenant, Notification)) == 1


async def test_the_link_check_queues_the_announcement_when_it_finishes(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, jobs: None
) -> None:
    async def resolver(host: str, port: int) -> list[str]:
        return ["93.184.215.14"]

    patch = pytest.MonkeyPatch()
    patch.setattr(http_client, "RESOLVER", resolver)
    patch.setattr(
        http_client,
        "TRANSPORT",
        httpx2.MockTransport(lambda request: httpx2.Response(404)),
    )
    try:
        who = await person(company_engine, tenant)
        admin = RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(who),
            tenant_id=tenant,
            capabilities=frozenset({"counties.manage", "counties.view"}),
        )
        async with transaction(company_engine, admin) as ctx:
            made = await county_service.add_county(ctx, CountyCreate(state="PA", name="Erie"))
            await county_service.add_link(
                ctx, made.id, LinkCreate(kind="tax", url="a.example.gov/gone")
            )
            await county_service.run_link_check(ctx)
        await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
        await run_jobs(company_engine)
        assert county_jobs.ANNOUNCE_JOB == "notifications.announce_broken_links"
        rows = await stored(company_engine, tenant, Notification)
        assert [(row.account_id, row.kind) for row in rows] == [(who, Kind.LINK_CHECK_FAILED)]
    finally:
        patch.undo()


async def test_late_orders_notify_order_viewers_once_a_day(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    order_tests.PEOPLE[tenant] = await person(company_engine, tenant)
    http = order_tests.admin(served, tenant)
    ids = order_tests.seed(http)
    late = order_tests.create(http, ids)
    order_tests.create(http, ids)
    viewer = await person(company_engine, tenant)
    await join_role(company_engine, tenant, viewer, BuiltinRole.ADMIN)
    await jobs.announce_breaches(work(company_engine, tenant))
    assert await stored(company_engine, tenant, Notification) == []
    with owner.begin() as db:
        db.execute(
            text("UPDATE orders SET due_at = now() - interval '3 hours' WHERE id = :id"),
            {"id": late["id"]},
        )
    await jobs.announce_breaches(work(company_engine, tenant))
    await jobs.announce_breaches(work(company_engine, tenant))
    rows = [r for r in await stored(company_engine, tenant, Notification) if r.account_id == viewer]
    assert [(r.kind, r.title, r.link) for r in rows] == [
        (Kind.ORDER_BREACHED, "1 order past due", "/orders")
    ]
    assert late["number"] in rows[0].body
    with owner.begin() as db:
        db.execute(
            text("UPDATE orders SET due_at = now() - interval '5 days' WHERE id = :id"),
            {"id": late["id"]},
        )
    before = len(await stored(company_engine, tenant, Notification))
    await jobs.announce_breaches(work(company_engine, tenant))
    assert len(await stored(company_engine, tenant, Notification)) == before


async def test_lead_follow_ups_go_to_the_owner_or_to_the_lead_managers(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    lead_tests.PEOPLE[tenant] = await person(company_engine, tenant)
    http = lead_tests.admin(served, tenant)
    owner_id = await person(company_engine, tenant)
    manager = await person(company_engine, tenant)
    await join_role(company_engine, tenant, manager, BuiltinRole.ADMIN)
    rep = await person(company_engine, tenant)
    sales = await custom_role(company_engine, tenant, {"leads.view": "own", "leads.manage": "own"})
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(RoleMember(tenant_id=tenant, role_id=sales, account_id=rep))
    lead_tests.make(http, "Owned A", owner_id=str(owner_id), next_follow_up_on="2020-01-01")
    lead_tests.make(http, "Owned B", owner_id=str(owner_id), flagged=True)
    lead_tests.make(http, "Unowned", next_follow_up_on="2020-01-01")
    lead_tests.make(http, "Fine", owner_id=str(owner_id))
    await jobs.announce_follow_ups(work(company_engine, tenant))
    await jobs.announce_follow_ups(work(company_engine, tenant))
    rows = await stored(company_engine, tenant, Notification)
    seen = {(row.account_id, row.title) for row in rows}
    assert (owner_id, "2 leads to follow up") in seen
    assert (manager, "1 lead to follow up") in seen
    assert rep not in {account for account, _ in seen}
    assert len(rows) == len(seen)
    mails = await stored(company_engine, tenant, OutgoingEmail)
    assert len(mails) == len(rows)


async def test_breaches_include_fully_finished_unsent_orders_and_reach_only_those_who_may_see_them(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    order_tests.PEOPLE[tenant] = await person(company_engine, tenant)
    http = order_tests.admin(served, tenant)
    ids = order_tests.seed(http)
    late = order_tests.create(http, ids)
    other = order_tests.create(http, ids)
    manager = await person(company_engine, tenant)
    await join_role(company_engine, tenant, manager, BuiltinRole.LEAD)
    worker = await person(company_engine, tenant)
    await join_role(company_engine, tenant, worker, BuiltinRole.STAFF)
    bystander = await person(company_engine, tenant)
    await join_role(company_engine, tenant, bystander, BuiltinRole.STAFF)
    with owner.begin() as db:
        db.execute(
            text("UPDATE orders SET due_at = now() - interval '3 hours' WHERE id IN (:a, :b)"),
            {"a": late["id"], "b": other["id"]},
        )
        db.execute(
            text(
                "UPDATE order_stages SET status = 'finished', finished_at = now(),"
                " finished_by_id = :who WHERE order_id = :id"
            ),
            {"who": str(worker), "id": late["id"]},
        )
    await jobs.announce_breaches(work(company_engine, tenant))
    rows = await stored(company_engine, tenant, Notification)
    by_account = {r.account_id: r for r in rows if r.kind is Kind.ORDER_BREACHED}
    assert late["number"] in by_account[manager].body
    assert other["number"] in by_account[manager].body
    assert late["number"] in by_account[worker].body
    assert other["number"] not in by_account[worker].body
    assert bystander not in by_account
