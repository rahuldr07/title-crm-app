import asyncio
from collections.abc import Iterator
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import Session

from tests.auth.conftest import account as make_account
from tests.auth.conftest import client as auth_client
from tests.auth.conftest import csrf, grant, signed_in, use
from tests.auth.test_links import mails
from tests.core.test_dependencies import serve
from tests.permissions.conftest import ADMIN, held
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.auth.models import Account, AccountStatus, EmailKind
from titlecrm.provision import NewCompany, provision

client = auth_client
COMPANY = "/api/company"
HOLIDAYS = f"{COMPANY}/holidays"
ADD_HOLIDAY = f"{HOLIDAYS}/add"


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as served_client:
        yield app, served_client
    settings.cache_clear()


def act_as(app: FastAPI, tenant: UUID, *capabilities: str) -> None:
    who = Identity(tenant, UserActor(uuid7()), frozenset(capabilities))
    app.dependency_overrides[identity] = lambda: who


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json().get("code", "")


def test_a_new_company_has_default_settings_and_its_plan(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, "company.view")
    found = http.get(COMPANY).json()
    assert found["id"] == str(tenant)
    assert (found["plan"], found["seats"], found["seats_used"]) == ("standard", 50, 0)
    assert (found["staff_tz"], found["client_tz"], found["date_format"]) == (
        "Asia/Kolkata",
        "America/New_York",
        "dd MMM yyyy",
    )
    assert found["home_state"] is None


def test_an_admin_changes_settings_and_unknown_zones_are_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, "company.view", "company.manage")
    changed = http.post(
        f"{COMPANY}/change",
        json={
            "home_state": "Telangana",
            "client_tz": "America/Chicago",
            "date_format": "dd/MM/yyyy",
        },
    )
    assert changed.status_code == 200
    body = changed.json()
    assert (body["home_state"], body["client_tz"], body["date_format"]) == (
        "Telangana",
        "America/Chicago",
        "dd/MM/yyyy",
    )
    assert body["staff_tz"] == "Asia/Kolkata"
    wrong = http.post(f"{COMPANY}/change", json={"staff_tz": "Mars/Olympus"})
    assert problem(wrong) == (422, "invalid")
    assert (
        http.post(ADD_HOLIDAY, json={"day": 0, "name": "x", "calendar": "staff"}).status_code == 422
    )
    assert http.post(f"{COMPANY}/change", json={"date_format": "yy"}).status_code == 422
    assert http.get(COMPANY).json()["staff_tz"] == "Asia/Kolkata"


def test_reading_and_changing_need_their_capabilities(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant)
    assert problem(http.get(COMPANY)) == (403, "permissions.missing")
    assert problem(http.get(HOLIDAYS, params={"year": 2026})) == (403, "permissions.missing")
    act_as(app, tenant, "company.view")
    assert problem(http.post(f"{COMPANY}/change", json={"home_state": "X"})) == (
        403,
        "permissions.missing",
    )
    body = {"day": "2026-10-02", "name": "Gandhi Jayanti", "calendar": "staff"}
    assert problem(http.post(ADD_HOLIDAY, json=body)) == (403, "permissions.missing")


def test_holidays_are_kept_per_calendar_and_listed_by_year(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, "company.view", "company.manage")
    gandhi = {"day": "2026-10-02", "name": "Gandhi Jayanti", "calendar": "staff"}
    made = http.post(ADD_HOLIDAY, json=gandhi)
    assert made.status_code == 201
    assert problem(http.post(ADD_HOLIDAY, json=gandhi)) == (409, "company.holiday_exists")
    us = {"day": "2026-10-02", "name": "Office closed", "calendar": "client"}
    assert http.post(ADD_HOLIDAY, json=us).status_code == 201
    http.post(ADD_HOLIDAY, json={"day": "2026-11-26", "name": "Thanksgiving", "calendar": "client"})
    http.post(ADD_HOLIDAY, json={"day": "2027-01-26", "name": "Republic Day", "calendar": "staff"})
    year = http.get(HOLIDAYS, params={"year": 2026}).json()
    assert [(row["day"], row["calendar"]) for row in year] == [
        ("2026-10-02", "client"),
        ("2026-10-02", "staff"),
        ("2026-11-26", "client"),
    ]
    staff_only = http.get(HOLIDAYS, params={"year": 2026, "calendar": "staff"}).json()
    assert [row["name"] for row in staff_only] == ["Gandhi Jayanti"]
    gone = http.post(f"{HOLIDAYS}/{made.json()['id']}/remove")
    assert gone.status_code == 204
    assert problem(http.post(f"{HOLIDAYS}/{made.json()['id']}/remove")) == (
        404,
        "company.holiday_not_found",
    )
    assert http.post(ADD_HOLIDAY, json=gandhi).status_code == 201


async def test_one_company_never_sees_another_companys_holidays(
    client: TestClient,
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    company_engine: AsyncEngine,
) -> None:
    app, http = served
    act_as(app, tenant, "company.view", "company.manage")
    made = http.post(
        ADD_HOLIDAY, json={"day": "2026-08-15", "name": "Independence Day", "calendar": "staff"}
    )
    other = await provision(
        company_engine,
        NewCompany(
            f"other-{uuid7().hex[:8]}", "Other Co", f"boss-{uuid7().hex}@other.example", "Boss"
        ),
    )
    act_as(app, other, "company.view", "company.manage")
    assert http.get(HOLIDAYS, params={"year": 2026}).json() == []
    assert http.get(COMPANY).json()["id"] == str(other)
    assert problem(http.post(f"{HOLIDAYS}/{made.json()['id']}/remove")) == (
        404,
        "company.holiday_not_found",
    )


async def test_provisioning_creates_settings_and_an_invited_admin_with_an_invite_email(
    client: TestClient, company_engine: AsyncEngine, owner: Engine
) -> None:
    email = f"jos\u00e9-{uuid7().hex}@keystone.example"
    tenant = await provision(
        company_engine,
        NewCompany(
            f"ks-{uuid7().hex[:8]}",
            "Keystone Abstract",
            email.upper().replace("\u00c9", "E\u0301"),
            "Bala",
            "pro",
            12,
        ),
    )
    with Session(owner) as db:
        row = db.execute(
            text("SELECT plan, seats FROM tenants WHERE id = :id"), {"id": tenant}
        ).one()
        admin = db.scalars(select(Account).where(Account.tenant_id == tenant)).one()
        settings_rows = db.execute(
            text("SELECT count(*) FROM company_settings WHERE tenant_id = :id"), {"id": tenant}
        ).scalar_one()
    assert tuple(row) == ("pro", 12)
    assert settings_rows == 1
    assert (admin.email, admin.name, admin.status) == (email, "Bala", AccountStatus.INVITED)
    assert await held(company_engine, tenant, admin.id) == frozenset()
    with owner.begin() as db:
        db.execute(
            update(Account).where(Account.id == admin.id).values(status=AccountStatus.ACTIVE)
        )
    assert await held(company_engine, tenant, admin.id) == ADMIN
    [mail] = mails(owner, admin.id)
    assert (mail.kind, mail.to_address) == (EmailKind.INVITE, email)


async def test_provisioning_refuses_a_bad_slug_or_no_seats(company_engine: AsyncEngine) -> None:
    with pytest.raises(ValueError, match="slug"):
        await provision(company_engine, NewCompany("Bad Slug", "X", "a@b.example", "A"))
    with pytest.raises(ValueError, match="seats"):
        await provision(company_engine, NewCompany("okslug", "X", "a@b.example", "A", seats=0))


def invite(http: TestClient, headers: dict[str, str]) -> Any:
    return http.post(
        "/api/auth/accounts",
        json={"email": f"new-{uuid7().hex}@acme.example", "name": "New Person"},
        headers=headers,
    )


async def test_inviting_past_the_seat_limit_is_refused_and_disabling_frees_a_seat(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    with owner.begin() as db:
        db.execute(text("UPDATE tenants SET seats = 2 WHERE id = :id"), {"id": tenant})
    boss = await make_account(company_engine, tenant, f"boss-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, boss))
    grant(client, "auth.accounts.invite")
    headers = csrf(client)
    assert invite(client, headers).status_code == 201
    assert problem(invite(client, headers)) == (409, "auth.seats_full")
    with owner.begin() as db:
        db.execute(
            update(Account)
            .where(Account.tenant_id == tenant, Account.id != boss)
            .values(status=AccountStatus.DISABLED)
        )
    assert invite(client, headers).status_code == 201


async def test_two_invites_at_once_cannot_both_take_the_last_seat(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    with owner.begin() as db:
        db.execute(text("UPDATE tenants SET seats = 2 WHERE id = :id"), {"id": tenant})
    boss = await make_account(company_engine, tenant, f"boss-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, boss))
    grant(client, "auth.accounts.invite")
    headers = csrf(client)
    results = await asyncio.gather(*(asyncio.to_thread(invite, client, headers) for _ in range(4)))
    assert sorted(response.status_code for response in results) == [201, 409, 409, 409]
    with owner.connect() as db:
        holding = db.execute(
            text(
                "SELECT count(*) FROM accounts WHERE tenant_id = :id"
                " AND status IN ('active', 'invited')"
            ),
            {"id": tenant},
        ).scalar_one()
    assert holding == 2


def status_by_code(http: TestClient, code: str) -> dict[str, Any]:
    return next(row for row in http.get("/api/statuses").json() if row["code"] == code)


def test_status_flags_are_refused_where_they_would_break_the_pipeline(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, "settings.workflow.view", "settings.workflow.manage")

    def change(code: str, **flags: bool) -> Any:
        return http.post(f"/api/statuses/{status_by_code(http, code)['id']}/change", json=flags)

    for code in ("sent", "canceled"):
        assert problem(change(code, pauses_clock=True)) == (422, "company.status_locked")
        assert problem(
            change(code, needs_reason=not status_by_code(http, code)["needs_reason"])
        ) == (
            422,
            "company.status_locked",
        )
    assert problem(change("wip", pauses_clock=True)) == (422, "company.main_status_cannot_pause")
    assert change("wip", pauses_clock=False).status_code == 200
    assert (
        change("sent", needs_reason=status_by_code(http, "sent")["needs_reason"]).status_code == 200
    )
    renamed = http.post(
        f"/api/statuses/{status_by_code(http, 'sent')['id']}/change", json={"name": "Delivered"}
    )
    assert renamed.status_code == 200
    assert change("wip", needs_reason=True).status_code == 200
    assert change("hold", pauses_clock=False, needs_reason=False).status_code == 200
    assert status_by_code(http, "hold")["pauses_clock"] is False
    assert status_by_code(http, "sent")["pauses_clock"] is False
    assert status_by_code(http, "wip")["pauses_clock"] is False


def test_a_company_without_its_settings_row_gets_a_clear_refusal(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    app, http = served
    act_as(app, tenant, "company.view")
    with owner.begin() as db:
        db.execute(text("DELETE FROM company_settings WHERE tenant_id = :t"), {"t": tenant})
    assert problem(http.get(COMPANY)) == (409, "company.settings_missing")
