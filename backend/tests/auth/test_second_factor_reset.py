import asyncio
import re
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import Session

from tests.auth.conftest import (
    PASSWORD,
    account,
    attempt,
    breach_range,
    breached,
    csrf,
    deliver,
    events,
    guard,
    link_token,
    set_guard,
    signed_in,
    use,
)
from tests.auth.test_links import (
    NEW,
    check,
    enrolled,
    links_of,
    live_sessions,
    mails,
    open_challenges,
    problem,
    stepped_up,
)
from tests.auth.test_reauthentication import passkey_step_up, step_up_options, with_passkey
from tests.auth.test_second_factors import held
from tests.conftest import provision
from tests.permissions.conftest import join_role, person
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.modules.auth import service
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.models import (
    Account,
    AccountLink,
    AccountStatus,
    EmailKind,
    SecondFactorReset,
)
from titlecrm.modules.permissions.models import BuiltinRole

CHECKED = "Video call with their lead, who knows them"
SHOWN = r"^[0-9]{4}-[0-9]{4}$"


async def as_admin(
    client: TestClient,
    engine: AsyncEngine,
    owner: Engine,
    tenant: UUID,
    role: BuiltinRole = BuiltinRole.ADMIN,
) -> tuple[UUID, dict[str, str]]:
    who = await account(engine, tenant, f"admin-{uuid7().hex}@acme.example")
    await join_role(engine, tenant, who, role)
    return who, await resume(client, engine, owner, tenant, who)


async def resume(
    client: TestClient, engine: AsyncEngine, owner: Engine, tenant: UUID, who: UUID
) -> dict[str, str]:
    use(client, await signed_in(engine, tenant, who, "password+passkey"))
    stepped_up(owner, client)
    return csrf(client)


def with_authenticator(client: TestClient, owner: Engine, raw: str) -> dict[str, str]:
    use(client, raw)
    stepped_up(owner, client)
    return csrf(client)


def request_reset(client: TestClient, target: UUID, headers: dict[str, str]) -> Any:
    return client.post(
        f"/api/auth/accounts/{target}/second-factor-resets",
        json={"identity_check": CHECKED},
        headers=headers,
    )


def approve(client: TestClient, reset: str, headers: dict[str, str]) -> Any:
    return client.post(f"/api/auth/second-factor-resets/{reset}/approve", headers=headers)


def complete(client: TestClient, token: str, code: str, secret: str = NEW) -> Any:
    return client.post(
        "/api/auth/second-factor-reset/complete",
        json={"token": token, "reset_code": code, "password": secret},
    )


def resets_of(owner: Engine, who: UUID) -> list[SecondFactorReset]:
    with Session(owner) as db:
        return list(
            db.scalars(
                select(SecondFactorReset)
                .where(SecondFactorReset.account_id == who)
                .order_by(SecondFactorReset.created_at, SecondFactorReset.id)
            )
        )


def backdate(owner: Engine, who: UUID) -> None:
    with owner.begin() as db:
        for model in (SecondFactorReset, AccountLink):
            db.execute(
                update(model)
                .where(model.account_id == who)
                .values(created_at=model.created_at - timedelta(minutes=2))
            )


def expire_resets(owner: Engine, who: UUID) -> None:
    with owner.begin() as db:
        db.execute(
            update(SecondFactorReset)
            .where(SecondFactorReset.account_id == who)
            .values(expires_at=func.now() - timedelta(seconds=1))
        )


async def staff(
    client: TestClient, engine: AsyncEngine, tenant: UUID, role: BuiltinRole | None = None
) -> tuple[str, UUID]:
    email, who, *_ = await enrolled(client, engine, tenant, f"target-{uuid7().hex[-12:]}")
    if role is not None:
        await join_role(engine, tenant, who, role)
    return email, who


@pytest.mark.usefixtures("answering")
async def test_an_admin_resets_a_staff_members_factors_end_to_end(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, target = await staff(client, company_engine, tenant, BuiltinRole.LEAD)
    other = TestClient(client.app, base_url="https://testserver")
    assert attempt(other, email, PASSWORD).status_code == 200
    set_guard(owner, tenant, target, 3)
    before = (
        events(owner, "second_factor_reset.requested"),
        events(owner, "second_factor_reset.completed"),
    )
    admin, headers = await as_admin(client, company_engine, owner, tenant)
    response = request_reset(client, target, headers)
    assert response.status_code == 201
    body = response.json()
    code = body["reset_code"]
    assert re.fullmatch(SHOWN, code)
    assert (body["needs_approval"], body["requested_by"], body["identity_check"]) == (
        False,
        str(admin),
        CHECKED,
    )
    *_, sent = await deliver(company_engine, owner, target)
    assert code not in sent
    assert code.replace("-", "") not in sent
    found = re.search(r"/reset-second-factors#(\S+)", sent)
    assert found is not None
    token = found[1]
    assert check(client, token).json()["purpose"] == "second_factor_reset"
    bare = {"token": token, "reset_code": code}
    assert problem(client.post("/api/auth/second-factor-reset/complete", json=bare)) == (
        422,
        "invalid",
    )
    done = complete(client, token, code)
    assert (done.status_code, done.json()) == (200, {"next": "sign_in"})
    assert not done.cookies.get(COOKIE)
    assert held(owner, target) == (0, 0, 0)
    assert (live_sessions(owner, target), open_challenges(owner, target)) == (0, 0)
    assert guard(owner, target) == (0, None)
    assert all(link.used_at or link.revoked_at for link in links_of(owner, target))
    assert len(mails(owner, target, EmailKind.SECOND_FACTORS_REMOVED)) == 1
    assert (
        events(owner, "second_factor_reset.requested"),
        events(owner, "second_factor_reset.completed"),
    ) == (before[0] + 1, before[1] + 1)
    [reset] = resets_of(owner, target)
    assert reset.completed_at is not None
    assert problem(attempt(client, email, PASSWORD)) == (401, "auth.sign_in_failed")
    assert attempt(client, email, NEW).json() == {"next": "enrol_second_factor", "methods": []}


@pytest.mark.usefixtures("answering")
async def test_requesting_needs_the_capability_a_passkey_session_and_a_step_up(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant, BuiltinRole.LEAD)
    assert problem(request_reset(client, target, headers)) == (403, "permissions.missing")
    who, _ = await as_admin(client, company_engine, owner, tenant)
    raw = await signed_in(company_engine, tenant, who, "password+totp")
    headers = with_authenticator(client, owner, raw)
    assert problem(request_reset(client, target, headers)) == (403, "auth.passkey_required")
    who, _ = await as_admin(client, company_engine, owner, tenant)
    use(client, await signed_in(company_engine, tenant, who, "password+passkey"))
    assert problem(request_reset(client, target, csrf(client))) == (401, "auth.step_up_required")
    assert resets_of(owner, target) == []


@pytest.mark.usefixtures("answering")
async def test_an_approver_in_an_authenticator_session_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    reset = request_reset(client, target, headers).json()["id"]
    who, _ = await as_admin(client, company_engine, owner, tenant)
    raw = await signed_in(company_engine, tenant, who, "password+totp")
    headers = with_authenticator(client, owner, raw)
    assert problem(approve(client, reset, headers)) == (403, "auth.passkey_required")


async def test_an_admin_cannot_request_a_reset_of_their_own_factors(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, headers = await as_admin(client, company_engine, owner, tenant)
    assert problem(request_reset(client, who, headers)) == (403, "auth.own_reset")


async def test_a_missing_other_company_or_inactive_account_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    elsewhere = await provision(company_engine)
    far = await account(company_engine, elsewhere, f"far-{elsewhere.hex}@acme.example")
    disabled = await person(company_engine, tenant, AccountStatus.DISABLED)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    assert problem(request_reset(client, uuid7(), headers)) == (404, "auth.account_not_found")
    assert problem(request_reset(client, far, headers)) == (404, "auth.account_not_found")
    assert problem(request_reset(client, disabled, headers)) == (409, "auth.not_active")


@pytest.mark.usefixtures("answering")
async def test_resetting_an_admin_sends_no_link_until_a_second_admin_approves(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    requested = request_reset(client, target, headers).json()
    code = requested["reset_code"]
    assert requested["needs_approval"] is True
    [started] = mails(owner, target)[-1:]
    assert started.kind == EmailKind.RESET_STARTED
    assert started.sealed_token is None
    assert code.replace("-", "") not in started.body
    assert [link.purpose for link in links_of(owner, target)] == []
    approver, headers = await as_admin(client, company_engine, owner, tenant)
    approved = approve(client, requested["id"], headers)
    assert approved.status_code == 200
    assert approved.json()["approved_by"] == str(approver)
    assert approved.json()["reset_code"] is None
    [link] = links_of(owner, target)
    assert datetime.fromisoformat(approved.json()["expires_at"]) == link.expires_at
    token = await link_token(company_engine, owner, target)
    assert complete(client, token, code).status_code == 200
    assert held(owner, target) == (0, 0, 0)


@pytest.mark.usefixtures("answering")
async def test_neither_the_requester_nor_the_target_can_approve(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    requester, headers = await as_admin(client, company_engine, owner, tenant)
    reset = request_reset(client, target, headers).json()["id"]
    assert problem(approve(client, reset, headers)) == (403, "permissions.own_request")
    headers = await resume(client, company_engine, owner, tenant, target)
    assert problem(approve(client, reset, headers)) == (403, "permissions.own_request")
    self_approval = (
        update(SecondFactorReset)
        .where(SecondFactorReset.id == UUID(reset))
        .values(approved_by=requester, approved_at=func.now())
    )
    with pytest.raises(IntegrityError), owner.begin() as db:
        db.execute(self_approval)
    assert resets_of(owner, target)[0].approved_by is None


@pytest.mark.usefixtures("answering")
async def test_approving_twice_or_a_reset_that_needs_no_approval_conflicts(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, plain = await staff(client, company_engine, tenant)
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    unneeded = request_reset(client, plain, headers).json()["id"]
    needed = request_reset(client, target, headers).json()["id"]
    _, headers = await as_admin(client, company_engine, owner, tenant)
    assert problem(approve(client, unneeded, headers)) == (409, "auth.approval_not_needed")
    assert approve(client, needed, headers).status_code == 200
    assert problem(approve(client, needed, headers)) == (409, "auth.approval_not_needed")
    assert len(links_of(owner, target)) == 1


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_two_concurrent_approvals_send_one_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    reset = UUID(request_reset(client, target, headers).json()["id"])
    approvers = [
        await account(company_engine, tenant, f"b-{uuid7().hex}@acme.example") for _ in range(2)
    ]

    async def decide(approver: UUID) -> str:
        ctx = RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(approver),
            tenant_id=tenant,
            capabilities=frozenset({"auth.second_factors.reset"}),
            stepped_up_at=datetime.now(UTC),
        )
        try:
            async with transaction(company_engine, ctx) as scoped_ctx:
                await service.approve_second_factor_reset(scoped_ctx, reset)
        except Problem as error:
            return error.code
        return "approved"

    answers = await asyncio.gather(*(decide(approver) for approver in approvers))
    assert sorted(answers) == ["approved", "auth.approval_not_needed"]
    assert len(links_of(owner, target)) == 1
    assert len(mails(owner, target, EmailKind.SECOND_FACTOR_RESET)) == 1


@pytest.mark.usefixtures("answering")
async def test_an_approval_after_the_window_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    reset = request_reset(client, target, headers).json()["id"]
    expire_resets(owner, target)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    assert problem(approve(client, reset, headers)) == (409, "auth.reset_closed")
    assert links_of(owner, target) == []


@pytest.mark.usefixtures("answering")
async def test_another_admin_cannot_replace_an_open_reset_but_its_requester_can(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    first, first_headers = await as_admin(client, company_engine, owner, tenant)
    old = request_reset(client, target, first_headers).json()
    approver, approver_headers = await as_admin(client, company_engine, owner, tenant)
    assert approve(client, old["id"], approver_headers).status_code == 200
    old_token = await link_token(company_engine, owner, target)
    third, third_headers = await as_admin(client, company_engine, owner, tenant)
    assert problem(request_reset(client, target, third_headers)) == (409, "auth.reset_open")
    backdate(owner, target)
    headers = await resume(client, company_engine, owner, tenant, first)
    new = request_reset(client, target, headers)
    assert new.status_code == 201
    assert problem(complete(client, old_token, old["reset_code"])) == (410, "auth.link_expired")
    old_row, new_row = resets_of(owner, target)
    assert (old_row.cancelled_at is not None, new_row.cancelled_at) == (True, None)
    backdate(owner, target)
    headers = await resume(client, company_engine, owner, tenant, approver)
    assert approve(client, new.json()["id"], headers).status_code == 200
    token = await link_token(company_engine, owner, target)
    assert problem(complete(client, token, old["reset_code"])) == (422, "auth.reset_failed")
    expire_resets(owner, target)
    backdate(owner, target)
    headers = await resume(client, company_engine, owner, tenant, third)
    assert request_reset(client, target, headers).status_code == 201


@pytest.mark.usefixtures("answering")
async def test_requests_are_rate_limited_per_target(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, plain = await staff(client, company_engine, tenant)
    _, target = await staff(client, company_engine, tenant, BuiltinRole.ADMIN)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    for who in (plain, target):
        assert request_reset(client, who, headers).status_code == 201
        assert problem(request_reset(client, who, headers)) == (429, "auth.sent_recently")
        assert len(resets_of(owner, who)) == 1


@pytest.mark.usefixtures("answering")
async def test_a_wrong_code_answers_like_a_spent_link_and_counts_on_the_link_and_the_account(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    wrong = "0000-0000" if code != "0000-0000" else "1111-1111"
    counted = guard(owner, target)[0]
    before = events(owner, "second_factor_reset.failed")
    answers = [complete(client, token, wrong) for _ in range(5)]
    shapes = {
        (answer.status_code, answer.json()["code"], answer.json()["detail"]) for answer in answers
    }
    assert len(shapes) == 1
    assert problem(answers[0]) == (422, "auth.reset_failed")
    assert set(answers[0].json()["fields"]) == {"reset_code"}
    assert [link.failures for link in links_of(owner, target)] == [5]
    assert guard(owner, target)[0] == counted + 5
    assert events(owner, "second_factor_reset.failed") == before + 5
    assert problem(complete(client, token, code)) == (410, "auth.link_expired")
    assert held(owner, target)[0] == 1


@pytest.mark.usefixtures("answering")
async def test_the_code_is_stored_only_as_an_argon2_hash_and_never_audited_emailed_or_logged(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"].replace("-", "")
    await deliver(company_engine, owner, target)
    [reset] = resets_of(owner, target)
    assert reset.code_hash.startswith("p1$$argon2id$")
    found = {"tenant": tenant, "plain": f"%{code}%", "shown": f"%{code[:4]}-{code[4:]}%"}
    with owner.connect() as db:
        for query in (
            "SELECT count(*) FROM audit_log WHERE tenant_id = :tenant"
            " AND (concat(old_values, new_values) LIKE :plain"
            " OR concat(old_values, new_values) LIKE :shown"
            " OR concat(old_values, new_values) LIKE '%code_hash%')",
            "SELECT count(*) FROM security_events WHERE tenant_id = :tenant"
            " AND (detail::text LIKE :plain OR detail::text LIKE :shown)",
            "SELECT count(*) FROM auth_emails WHERE tenant_id = :tenant"
            " AND (body LIKE :plain OR body LIKE :shown)",
            "SELECT count(*) FROM procrastinate.procrastinate_jobs"
            " WHERE args::text LIKE :plain OR args::text LIKE :shown",
        ):
            assert db.execute(text(query), found).scalar_one() == 0
        redacted = db.execute(
            text("SELECT redacted_changes FROM audit_log WHERE row_id = :id"), {"id": reset.id}
        ).scalar_one()
    assert redacted == ["code_hash"]


@pytest.mark.usefixtures("answering")
async def test_a_reset_link_works_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    assert complete(client, token, code).status_code == 200
    assert problem(complete(client, token, code)) == (410, "auth.link_expired")


async def race(owner: Engine, who: UUID, calls: list[Callable[[], Any]]) -> list[Any]:
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=len(calls)) as pool, owner.connect() as db:
        db.execute(select(Account.id).where(Account.id == who).with_for_update())
        racing = [loop.run_in_executor(pool, call) for call in calls]
        await asyncio.sleep(1.5)
        db.rollback()
        return list(await asyncio.gather(*racing))


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_two_concurrent_completions_strip_factors_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    before = events(owner, "second_factor_reset.completed")
    answers = await race(owner, target, [lambda: complete(client, token, code)] * 2)
    assert sorted(problem(answer) for answer in answers) == [
        (200, ""),
        (422, "auth.reset_failed"),
    ]
    assert events(owner, "second_factor_reset.completed") == before + 1
    assert len(mails(owner, target, EmailKind.SECOND_FACTORS_REMOVED)) == 1


@pytest.mark.usefixtures("answering")
async def test_a_target_made_admin_after_the_request_is_approved_and_then_completes(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    requested = request_reset(client, target, headers).json()
    assert requested["needs_approval"] is False
    token = await link_token(company_engine, owner, target)
    await join_role(company_engine, tenant, target, BuiltinRole.ADMIN)
    waiting = complete(client, token, requested["reset_code"])
    assert problem(waiting) == (409, "auth.reset_needs_approval")
    assert held(owner, target)[0] == 1
    assert problem(check(client, token)) == (410, "auth.link_expired")
    [reset] = resets_of(owner, target)
    assert (reset.needs_approval, reset.completed_at, reset.cancelled_at) == (True, None, None)
    backdate(owner, target)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    before = len(mails(owner, target, EmailKind.SECOND_FACTOR_RESET))
    assert approve(client, requested["id"], headers).status_code == 200
    assert len(mails(owner, target, EmailKind.SECOND_FACTOR_RESET)) == before + 1
    fresh = await link_token(company_engine, owner, target)
    assert complete(client, fresh, requested["reset_code"]).status_code == 200
    assert held(owner, target) == (0, 0, 0)


@pytest.mark.usefixtures("answering")
async def test_the_new_password_is_screened_before_anything_is_removed(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, target = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    assert problem(complete(client, token, code, "too short")) == (422, "auth.weak_password")
    breach_range(monkeypatch, breached(NEW))
    assert problem(complete(client, token, code)) == (422, "auth.breached_password")
    assert held(owner, target)[0] == 1
    assert [link.failures for link in links_of(owner, target)] == [0]
    breach_range(monkeypatch)
    assert complete(client, token, code).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_an_admin_reset_completes_even_when_the_password_is_disabled(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, target = await staff(client, company_engine, tenant)
    set_guard(owner, tenant, target, 50, datetime.now(UTC) + timedelta(hours=1))
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    stranger = TestClient(client.app, base_url="https://testserver")
    wrong = "0000-0000" if code != "0000-0000" else "1111-1111"
    assert problem(complete(stranger, token, wrong)) == (422, "auth.reset_failed")
    assert guard(owner, target)[0] == 51
    assert [link.failures for link in links_of(owner, target)] == [1]
    assert complete(stranger, token, code).status_code == 200
    assert guard(owner, target) == (0, None)


@pytest.mark.usefixtures("answering")
async def test_the_open_list_shows_pending_requests_without_codes_and_needs_the_capability(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, stale = await staff(client, company_engine, tenant)
    _, live = await staff(client, company_engine, tenant)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    request_reset(client, stale, headers)
    expire_resets(owner, stale)
    made = request_reset(client, live, headers).json()
    listed = client.get("/api/auth/second-factor-resets")
    assert [(row["id"], row["reset_code"]) for row in listed.json()] == [(made["id"], None)]
    assert listed.json()[0]["identity_check"] == CHECKED
    await as_admin(client, company_engine, owner, tenant, BuiltinRole.LEAD)
    assert problem(client.get("/api/auth/second-factor-resets")) == (403, "permissions.missing")


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_a_sign_in_racing_a_reset_completion_leaves_no_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, target, totp, at, _ = await enrolled(client, company_engine, tenant, "racer")
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    other = TestClient(client.app, base_url="https://testserver")
    assert attempt(other, email, PASSWORD).status_code == 200

    def second_factor() -> Any:
        return other.post(
            "/api/auth/sign-in/totp", json={"code": totp.at(at + timedelta(seconds=30))}
        )

    answers = await race(owner, target, [second_factor, lambda: complete(client, token, code)])
    assert answers[1].status_code == 200
    assert answers[0].status_code != 409
    assert (live_sessions(owner, target), open_challenges(owner, target)) == (0, 0)


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_a_passkey_step_up_racing_a_reset_completion_never_answers_busy(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    target, key = await with_passkey(client, company_engine, tenant, "keyrace")
    stepper = TestClient(client.app, base_url="https://testserver")
    stepper.cookies.set(COOKIE, client.cookies[COOKIE])
    answer = key.sign(step_up_options(stepper))
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    answers = await race(
        owner,
        target,
        [lambda: passkey_step_up(stepper, answer), lambda: complete(client, token, code)],
    )
    assert answers[1].status_code == 200
    assert answers[0].status_code in {200, 401, 422}
    assert held(owner, target) == (0, 0, 0)


async def queued(owner: Engine, waiters: int) -> None:
    for _ in range(100):
        with owner.connect() as db:
            found = db.execute(
                text("SELECT count(DISTINCT pid) FROM pg_locks WHERE NOT granted")
            ).scalar_one()
        if found >= waiters:
            return
        await asyncio.sleep(0.05)


@pytest.mark.concurrency
@pytest.mark.parametrize(
    "route",
    [
        ("/api/auth/second-factors/recovery-codes", None),
        ("/api/auth/email-change", {"email": "elsewhere@acme.example"}),
    ],
)
@pytest.mark.usefixtures("answering")
async def test_a_write_queued_behind_a_reset_completion_finds_its_session_ended(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    route: tuple[str, dict[str, str] | None],
) -> None:
    path, body = route
    _, target = await staff(client, company_engine, tenant)
    mine = TestClient(client.app, base_url="https://testserver")
    mine.cookies.set(COOKIE, client.cookies[COOKIE])
    stepped_up(owner, mine)
    mine_headers = csrf(mine)
    _, headers = await as_admin(client, company_engine, owner, tenant)
    code = request_reset(client, target, headers).json()["reset_code"]
    token = await link_token(company_engine, owner, target)
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=2) as pool, owner.connect() as db:
        db.execute(select(Account.id).where(Account.id == target).with_for_update())
        completing = loop.run_in_executor(pool, lambda: complete(client, token, code))
        await queued(owner, 1)
        writing = loop.run_in_executor(
            pool, lambda: mine.post(path, json=body, headers=mine_headers)
        )
        await queued(owner, 2)
        db.rollback()
        done, written = await asyncio.gather(completing, writing)
    assert done.status_code == 200
    assert problem(written) == (401, "auth.signed_out")
    assert held(owner, target) == (0, 0, 0)
    assert [link for link in links_of(owner, target) if link.used_at is link.revoked_at] == []
