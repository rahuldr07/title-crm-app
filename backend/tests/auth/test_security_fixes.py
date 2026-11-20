import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid7

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import Session

from tests.auth.conftest import (
    PASSWORD,
    WRONG,
    account,
    attempt,
    breach_range,
    breached,
    deliver,
    enrolled,
    events,
    guard,
    require_second_factor,
    session_of,
    set_guard,
    signed_in,
)
from tests.auth.test_guards import wait_over
from tests.auth.test_links import mails, problem
from tests.auth.test_reauthentication import away, change, unlock
from tests.auth.test_sign_in_details import code_for, email_in, sign_in
from tests.conftest import provision
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.infrastructure import pwned
from titlecrm.modules.auth import hits
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.models import (
    Account,
    AccountSession,
    EmailKind,
    RateHit,
    SpentProof,
)
from titlecrm.modules.auth.rules import ABSOLUTE, password_disabled_alert


def session_row(owner: Engine, raw: str) -> AccountSession:
    with Session(owner) as db:
        return db.execute(
            select(AccountSession).where(AccountSession.id == session_of(owner, raw))
        ).scalar_one()


async def test_a_new_session_lasts_twenty_four_hours(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, email_in(tenant, "day"))
    row = session_row(owner, await signed_in(company_engine, tenant, who))
    assert timedelta(hours=24) == ABSOLUTE
    assert abs(row.expires_at - row.created_at - timedelta(hours=24)) < timedelta(seconds=1)


async def test_unlock_neither_extends_the_session_nor_its_cookie(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "late")
    raw = client.cookies[COOKIE]
    sid = session_of(owner, raw)
    change(
        owner,
        sid,
        remember=True,
        expires_at=func.now() + timedelta(hours=1),
        last_seen_at=func.now() - timedelta(minutes=31),
    )
    before = session_row(owner, raw).expires_at
    response = unlock(client)
    assert response.status_code == 200
    cookie = next(v for _, v in response.headers.multi_items() if v.startswith(COOKIE))
    age = int(cookie.split("Max-Age=")[1].split(";")[0])
    assert 3500 < age <= 3600
    with owner.connect() as db:
        after = db.execute(
            select(AccountSession.expires_at).where(AccountSession.id == sid)
        ).scalar_one()
    assert after == before


async def test_wrong_unlocks_across_lock_cycles_do_not_sign_the_session_out(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "cycles")
    answers = []
    for secret in (WRONG, PASSWORD, WRONG, WRONG, WRONG, WRONG, PASSWORD):
        away(owner, client)
        wait_over(owner, who)
        answers.append(unlock(client, secret).status_code)
    assert answers == [422, 200, 422, 422, 422, 422, 200]


async def test_a_breached_right_password_looks_exactly_like_a_wrong_one(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = email_in(tenant, "stuffed")
    who = await account(company_engine, tenant, email)
    wrong = attempt(client, email, WRONG)
    breach_range(monkeypatch, breached(PASSWORD))
    stuffed = attempt(client, email, PASSWORD)
    assert stuffed.status_code == wrong.status_code
    assert stuffed.json() | {"request_id": 0} == wrong.json() | {"request_id": 0}
    assert stuffed.headers.get("set-cookie") == wrong.headers.get("set-cookie")
    assert events(owner, "sign_in.password_breached") >= 1
    [notice] = mails(owner, who, EmailKind.BREACHED)
    assert "breach" in notice.body
    again = attempt(client, email, PASSWORD)
    assert again.status_code == 401
    assert len(mails(owner, who, EmailKind.BREACHED)) == 1
    assert COOKIE not in client.cookies


async def test_a_password_checked_before_is_checked_again_at_every_sign_in(
    client: TestClient,
    company_engine: AsyncEngine,
    relaxed: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = email_in(relaxed, "old-check")
    await account(company_engine, relaxed, email)
    assert attempt(client, email, PASSWORD).status_code == 200
    client.cookies.clear()
    with owner.begin() as db:
        db.execute(
            update(Account)
            .where(Account.email == email)
            .values(password_checked_at=datetime.now(UTC) - timedelta(days=1))
        )
    breach_range(monkeypatch, breached(PASSWORD))
    assert attempt(client, email, PASSWORD).status_code == 401


def no_fresh_client() -> httpx2.AsyncClient:
    raise AssertionError("each lookup goes through the app's one breach client")


async def test_every_attempt_asks_the_breach_service_exactly_once(
    client: TestClient,
    company_engine: AsyncEngine,
    relaxed: UUID,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = email_in(relaxed, "uniform")
    await account(company_engine, relaxed, email)
    seen = breach_range(monkeypatch)
    monkeypatch.setattr(pwned, "opened", no_fresh_client)
    assert len(pwned.SHARED) == 1
    outcomes = []
    for address, secret in (
        (email_in(relaxed, "nobody"), PASSWORD),
        (email, WRONG),
        (email, PASSWORD),
    ):
        client.cookies.clear()
        before = len(seen)
        outcomes.append((attempt(client, address, secret).status_code, len(seen) - before))
    seen = breach_range(monkeypatch, breached(PASSWORD))
    client.cookies.clear()
    outcomes.append((attempt(client, email, PASSWORD).status_code, len(seen)))
    assert outcomes == [(401, 1), (401, 1), (200, 1), (401, 1)]


async def test_the_strict_policy_wants_the_email_code_before_enrolment_on_a_new_browser(
    client: TestClient, company_engine: AsyncEngine, owner: Engine
) -> None:
    strict = await provision(company_engine)
    await require_second_factor(company_engine, strict, required=True, email_codes=True)
    email = email_in(strict, "strict")
    who = await account(company_engine, strict, email)
    assert sign_in(client, email)["next"] == "email_code"
    assert problem(client.post("/api/auth/enrol/totp")) == (409, "auth.wrong_step")
    code = await code_for(company_engine, owner, who)
    done = client.post("/api/auth/sign-in/email-code", json={"code": code})
    assert (done.status_code, done.json()["next"]) == (200, "enrol_second_factor")
    assert COOKIE not in client.cookies
    assert client.post("/api/auth/enrol/totp").status_code == 200


async def test_the_test_client_shows_the_email_code_step_unless_a_test_opts_out(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = email_in(tenant, "unanswered")
    await account(company_engine, tenant, email)
    assert sign_in(client, email) == {"next": "email_code", "methods": ["email_code"]}


async def test_a_disabled_password_is_logged_emailed_and_alerted(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "disabled")
    who = await account(company_engine, relaxed, email)
    set_guard(owner, relaxed, who, 49)
    assert attempt(client, email).status_code == 401
    assert guard(owner, who)[0] == 50
    assert len(mails(owner, who, EmailKind.LOCKED_OUT)) == 1
    assert events(owner, "password.disabled") >= 1
    found = password_disabled_alert("Asha Rao", "ref", datetime.now(UTC))
    assert "Asha Rao" in found.title


async def test_unlock_waits_for_nothing_but_is_refused_for_a_disabled_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "standing")
    away(owner, client)
    set_guard(owner, tenant, who, 6, datetime.now(UTC) + timedelta(minutes=5))
    assert unlock(client).status_code == 200
    away(owner, client)
    set_guard(owner, tenant, who, 50)
    off = unlock(client)
    assert (off.status_code, off.json()["code"]) == (401, "auth.password_disabled")


async def test_one_network_cannot_drive_an_account_to_the_disable_threshold(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "pair")
    who = await account(company_engine, relaxed, email)
    for _ in range(14):
        wait_over(owner, who)
        assert attempt(client, email).status_code == 401
    assert guard(owner, who)[0] == 10


async def test_signing_out_with_an_unknown_cookie_still_clears_it(client: TestClient) -> None:
    client.cookies.set(COOKIE, "nonsense")
    response = client.post("/api/auth/sign-out")
    assert response.json() == {"next": "signed_out"}
    assert f'{COOKIE}="";' in response.headers["set-cookie"]


async def test_a_new_sign_in_ends_the_session_the_browser_held(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "replace")
    await account(company_engine, relaxed, email)
    assert attempt(client, email, PASSWORD).status_code == 200
    first = client.cookies[COOKIE]
    assert attempt(client, email, PASSWORD).status_code == 200
    old = session_row(owner, first)
    assert (old.revoked_at is not None, old.revoked_reason) == (True, "replaced")


async def test_a_new_browser_sign_in_by_second_factor_sends_the_new_device_notice(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "notice")
    [text] = [t for t in await deliver(company_engine, owner, who) if "signed in to" in t]
    assert "Title CRM account was signed in to" in text


async def test_the_shared_limits_are_one_store_for_every_instance(
    company_engine: AsyncEngine,
) -> None:
    key = f"test:{uuid7()}"
    answers = [await hits.allow_hit(company_engine, key, 2, timedelta(hours=1)) for _ in range(4)]
    assert answers == [True, True, False, False]
    nonce = uuid7().hex
    until = datetime.now(UTC) + timedelta(minutes=5)
    assert await hits.spend_proof(company_engine, nonce, until) is True
    assert await hits.spend_proof(company_engine, nonce, until) is False


async def test_the_purge_removes_old_hits_and_spent_proofs(
    company_engine: AsyncEngine, owner: Engine
) -> None:
    old = datetime.now(UTC) - timedelta(hours=3)
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("tests"), now=old)
    async with transaction(company_engine, anonymous) as ctx:
        await hits.add(ctx, "purge:old")
        ctx.db.add(SpentProof(id=uuid7(), nonce="purge-old", expires_at=old))
    await hits.record_hits(company_engine, "purge:new")
    await hits.purge(company_engine)
    with owner.connect() as db:
        keys = set(db.execute(select(RateHit.key).where(RateHit.key.like("purge:%"))).scalars())
        spent = db.execute(
            select(func.count()).select_from(SpentProof).where(SpentProof.nonce == "purge-old")
        ).scalar_one()
    assert keys == {"purge:new"}
    assert spent == 0


async def test_a_breached_failure_that_reaches_fifty_alerts_and_emails(
    client: TestClient,
    company_engine: AsyncEngine,
    relaxed: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = email_in(relaxed, "stuffed-fifty")
    who = await account(company_engine, relaxed, email)
    set_guard(owner, relaxed, who, 49)
    breach_range(monkeypatch, breached(PASSWORD))
    assert attempt(client, email, PASSWORD).status_code == 401
    assert len(mails(owner, who, EmailKind.LOCKED_OUT)) == 1


async def test_concurrent_link_requests_cannot_pass_the_hourly_limit(
    company_engine: AsyncEngine,
) -> None:
    key = f"race:{uuid7()}"
    answers = await asyncio.gather(
        *(hits.allow_hit(company_engine, key, 3, timedelta(hours=1)) for _ in range(10))
    )
    assert sorted(answers) == [False] * 7 + [True] * 3
