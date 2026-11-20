import asyncio
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime, timedelta
from typing import cast
from uuid import UUID, uuid7

import pyotp
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    account,
    attempt,
    enrolled,
    events,
    guard,
    set_guard,
)
from tests.conftest import clear_limits, provision
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.modules.auth import guards
from titlecrm.modules.auth import sign_in as sign_in_router
from titlecrm.modules.auth.dependencies import DEVICE_COOKIE
from titlecrm.modules.auth.flows import company_of, digest
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.models import KnownDevice, SignInGuard

LATER = timedelta(minutes=30)


def wait_over(owner: Engine, who: UUID) -> None:
    with owner.begin() as db:
        db.execute(update(SignInGuard).where(SignInGuard.account_id == who).values(wait_until=None))


def devices(owner: Engine, who: UUID) -> list[tuple[bytes, int]]:
    with owner.connect() as db:
        return [
            (row.token_hash, row.failures)
            for row in db.execute(
                select(KnownDevice.token_hash, KnownDevice.failures).where(
                    KnownDevice.account_id == who
                )
            )
        ]


def stranger(client: TestClient) -> TestClient:
    return TestClient(client.app, base_url="https://testserver")


async def test_a_completed_sign_in_resets_the_count(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at = await enrolled(client, company_engine, tenant, "reset")
    client.cookies.clear()
    for _ in range(3):
        attempt(client, email)
    assert guard(owner, who)[0] == 3
    assert attempt(client, email, PASSWORD).status_code == 200
    code = client.post("/api/auth/sign-in/totp", json={"code": totp.at(at + timedelta(seconds=30))})
    assert code.status_code == 200
    assert guard(owner, who) == (0, None)


async def test_an_abandoned_sign_in_after_the_right_password_counts_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"abandon-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    assert attempt(client, email, PASSWORD).status_code == 200
    assert guard(owner, who) == (1, None)


async def test_after_five_failures_even_the_right_password_is_refused_until_the_wait_ends(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"wait-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    for _ in range(5):
        assert attempt(client, email).status_code == 401
    failures, until = guard(owner, who)
    assert failures == 5
    assert until is not None
    assert timedelta(seconds=25) < until - datetime.now(UTC) <= timedelta(seconds=30)
    refused = attempt(client, email, PASSWORD)
    assert (refused.status_code, refused.json()["code"]) == (401, "auth.sign_in_failed")
    wait_over(owner, who)
    assert attempt(client, email, PASSWORD).status_code == 200


async def test_a_waiting_account_and_an_unknown_email_answer_alike(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = f"alike-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    set_guard(owner, tenant, who, 5, datetime.now(UTC) + LATER)
    hashes: list[int] = []
    opened: list[int] = []
    real_verify = sign_in_router.verify_password
    real_transaction = sign_in_router.transaction

    async def counted(password: str, stored: str | None) -> tuple[bool, str | None]:
        hashes.append(1)
        return await real_verify(password, stored)

    def counting(
        engine: AsyncEngine, ctx: RequestContext, *, read_only: bool = False
    ) -> AbstractAsyncContextManager[RequestContext]:
        opened.append(1)
        return real_transaction(engine, ctx, read_only=read_only)

    monkeypatch.setattr(sign_in_router, "verify_password", counted)
    monkeypatch.setattr(sign_in_router, "transaction", counting)
    monkeypatch.setattr(guards, "transaction", counting)
    seen = []
    for who_is in (email, f"nobody-{tenant.hex}@acme.example"):
        hashes.clear()
        opened.clear()
        response = attempt(client, who_is, PASSWORD)
        body = response.json()
        seen.append((response.status_code, body["code"], body["detail"], len(hashes), len(opened)))
    assert seen[0] == seen[1]
    assert seen[0][3] == sign_in_router.VERIFIES


async def test_attempts_during_a_wait_are_not_counted(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"during-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    for _ in range(8):
        attempt(client, email)
    assert guard(owner, who)[0] == 5


async def test_a_wait_is_logged_as_throttled_in_the_accounts_company(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"throttled-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    set_guard(owner, tenant, who, 5, datetime.now(UTC) + LATER)
    attempt(client, email)
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT account_id FROM security_events"
                " WHERE tenant_id = :tenant AND kind = 'sign_in.throttled'"
            ),
            {"tenant": tenant},
        ).scalar_one()
    assert logged == who


async def test_fifty_failures_disable_the_password_for_an_unknown_browser_and_log_it(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"disable-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    set_guard(owner, tenant, who, 49)
    before = events(owner, "password.disabled")
    attempt(client, email)
    assert guard(owner, who)[0] == 50
    assert events(owner, "password.disabled") == before + 1
    wait_over(owner, who)
    assert attempt(client, email, PASSWORD).status_code == 401
    assert guard(owner, who)[0] == 50


async def test_a_known_browser_still_signs_in_after_the_password_is_disabled_elsewhere(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "known")
    set_guard(owner, tenant, who, 50)
    assert attempt(stranger(client), email, PASSWORD).status_code == 401
    assert attempt(client, email, PASSWORD).status_code == 200


async def test_a_known_browser_past_its_own_five_failures_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "past")
    set_guard(owner, tenant, who, 50)
    for _ in range(5):
        attempt(client, email)
    assert [failures for _, failures in devices(owner, who)] == [5]
    assert attempt(client, email, PASSWORD).status_code == 401


async def test_second_factor_failures_count_toward_the_account(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, _ = await enrolled(client, company_engine, tenant, "factor")
    client.cookies.clear()
    attempt(client, email, PASSWORD)
    assert guard(owner, who)[0] == 1
    now = datetime.now(UTC)
    near = {totp.at(now + timedelta(seconds=30 * step)) for step in range(-2, 3)}
    wrong = next(f"{n:06d}" for n in range(10**6) if f"{n:06d}" not in near)
    assert client.post("/api/auth/sign-in/totp", json={"code": wrong}).status_code == 401
    assert guard(owner, who)[0] == 2


async def test_the_claim_is_committed_before_the_password_is_checked(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = f"first-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    seen: list[int] = []
    real = sign_in_router.verify_password

    async def checking(password: str, stored: str | None) -> tuple[bool, str | None]:
        seen.append(guard(owner, who)[0])
        return await real(password, stored)

    monkeypatch.setattr(sign_in_router, "verify_password", checking)
    attempt(client, email)
    assert seen == [1] * sign_in_router.VERIFIES


@pytest.mark.concurrency
@pytest.mark.usefixtures("client")
async def test_a_burst_of_twenty_claims_lets_only_five_through(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    for order in ("forward", "reverse"):
        who = await account(company_engine, tenant, f"burst-{order}-{tenant.hex}@acme.example")
        contexts = [company_of(tenant, who) for _ in range(20)]

        async def one(ctx: RequestContext, who: UUID = who) -> guards.Claim:
            async with transaction(company_engine, ctx) as scoped:
                return await guards.claim(scoped, who, None)

        ordered = contexts if order == "forward" else contexts[::-1]
        claims = await asyncio.gather(*(one(ctx) for ctx in ordered))
        assert sum(found.counter == "account" for found in claims) == 5


async def test_a_known_browser_signs_in_while_its_account_is_waiting(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "waiting")
    outsider = stranger(client)
    for _ in range(5):
        attempt(outsider, email)
    assert attempt(outsider, email, PASSWORD).status_code == 401
    assert attempt(client, email, PASSWORD).status_code == 200
    assert guard(owner, who)[0] == 5


async def test_a_known_browser_gets_five_tries_then_falls_back_to_the_account_wait(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "fallback")
    set_guard(owner, tenant, who, 5, datetime.now(UTC) + LATER)
    for _ in range(5):
        attempt(client, email)
    assert guard(owner, who)[0] == 5
    assert attempt(client, email, PASSWORD).status_code == 401


async def test_a_device_cookie_from_another_account_or_a_forged_one_does_not_help(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "theirs")
    borrowed = client.cookies[DEVICE_COOKIE]
    email = f"target-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    set_guard(owner, tenant, who, 5, datetime.now(UTC) + LATER)
    for device in (borrowed, "forged device cookie"):
        client.cookies.clear()
        client.cookies.set(DEVICE_COOKIE, device)
        assert attempt(client, email, PASSWORD).status_code == 401


async def test_a_device_older_than_a_year_is_not_trusted(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "old")
    with owner.begin() as db:
        db.execute(
            update(KnownDevice)
            .where(KnownDevice.account_id == who)
            .values(last_used_at=func.now() - timedelta(days=366))
        )
    set_guard(owner, tenant, who, 5, datetime.now(UTC) + LATER)
    assert attempt(client, email, PASSWORD).status_code == 401


@pytest.mark.usefixtures("client")
async def test_only_ten_devices_are_remembered_per_account(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"ten-{tenant.hex}@acme.example")
    for n in range(11):
        async with transaction(company_engine, company_of(tenant, who)) as ctx:
            await guards.remember_device(ctx, who, digest(f"device {n}"))
    kept = {device for device, _ in devices(owner, who)}
    assert len(kept) == 10
    assert digest("device 0") not in kept


async def test_a_password_matching_another_company_gives_this_companys_attempt_back(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"sibling-{tenant.hex}@acme.example"
    other = await provision(company_engine)
    mine = await account(company_engine, tenant, email)
    sibling = await account(company_engine, other, email)
    with owner.begin() as db:
        db.execute(text("UPDATE accounts SET password_hash = NULL WHERE id = :id"), {"id": sibling})
    for _ in range(4):
        attempt(client, email)
    assert attempt(client, email, PASSWORD).status_code == 200
    assert guard(owner, sibling) == (4, None)
    assert guard(owner, mine)[0] == 5


async def test_choosing_a_company_gives_back_every_matched_attempt(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"choose-{tenant.hex}@acme.example"
    first = await account(company_engine, tenant, email)
    second = await account(company_engine, await provision(company_engine), email)
    response = attempt(client, email, PASSWORD)
    assert response.json()["code"] == "auth.choose_company"
    assert guard(owner, first) == guard(owner, second) == (0, None)


@pytest.mark.usefixtures("answering")
async def test_a_client_over_its_failure_limit_gets_429_with_retry_after(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app = cast(FastAPI, client.app)
    email = f"flood-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    app.state.client_failures = ClientFailures("3/hour")
    for _ in range(3):
        assert attempt(client, email).status_code == 401
    refused = attempt(client, email)
    assert (refused.status_code, refused.json()["code"]) == (429, "auth.too_many_attempts")
    assert 0 < int(refused.headers["retry-after"]) <= 3600
    clear_limits(owner)
    assert attempt(client, email, PASSWORD).status_code == 200
    secret = client.post("/api/auth/enrol/totp").json()["secret"]
    wrong = str((int(pyotp.TOTP(secret).now()) + 1) % 10**6).zfill(6)
    for _ in range(3):
        confirm = client.post("/api/auth/enrol/totp/confirm", json={"code": wrong})
        assert confirm.status_code == 401
    refused = client.post("/api/auth/enrol/totp/confirm", json={"code": wrong})
    assert (refused.status_code, refused.json()["code"]) == (429, "auth.too_many_attempts")


@pytest.mark.concurrency
async def test_a_burst_from_one_client_cannot_outrun_its_failure_limit(
    client: TestClient, tenant: UUID
) -> None:
    cast(FastAPI, client.app).state.client_failures = ClientFailures("3/hour")
    answers = await asyncio.gather(
        *(
            asyncio.to_thread(attempt, client, f"burst-{step}-{tenant.hex}@acme.example")
            for step in range(12)
        )
    )
    assert sorted(answer.status_code for answer in answers) == [401] * 3 + [429] * 9


async def test_guard_and_device_rows_are_invisible_to_another_company(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await enrolled(client, company_engine, tenant, "hidden")
    attempt(client, f"hidden-{tenant.hex}@acme.example")
    other = await provision(company_engine)
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=other)
    async with transaction(company_engine, ctx) as scoped:
        assert (await scoped.db.scalars(select(SignInGuard.id))).all() == []
        assert (await scoped.db.scalars(select(KnownDevice.id))).all() == []
    async with transaction(company_engine, company_of(tenant, uuid7())) as scoped:
        assert (await scoped.db.scalars(select(KnownDevice.id))).all() != []
