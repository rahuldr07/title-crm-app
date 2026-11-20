import asyncio
import re
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, insert, select, text, update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import Session

from tests.auth.conftest import (
    ORIGIN,
    PASSWORD,
    WRONG,
    account,
    attempt,
    breach_range,
    breached,
    csrf,
    deliver,
    events,
    grant,
    guard,
    link_token,
    set_guard,
    signed_in,
    use,
)
from tests.auth.test_second_factor import enrol_authenticator, enrol_passkey, not_the_code
from tests.auth.test_second_factor import password as sign_in
from tests.conftest import provision
from tests.permissions.conftest import join_role
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.modules.auth import links
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.flows import company_of, digest, revoke_links
from titlecrm.modules.auth.models import (
    Account,
    AccountLink,
    AccountSession,
    AccountStatus,
    AuthEmail,
    EmailKind,
    Passkey,
    RecoveryCode,
    TotpCredential,
)
from titlecrm.modules.auth.passwords import hash_password
from titlecrm.modules.auth.rules import LinkPurpose
from titlecrm.modules.permissions.models import BuiltinRole

NEW = "vesper harbour lattice drifting"
INVITE = "auth.accounts.invite"
LATER = timedelta(seconds=30)


async def admin(client: TestClient, engine: AsyncEngine, tenant: UUID) -> dict[str, str]:
    who = await account(engine, tenant, f"admin-{uuid7().hex}@acme.example")
    use(client, await signed_in(engine, tenant, who))
    grant(client, INVITE)
    return csrf(client)


def invite(
    client: TestClient, headers: dict[str, str], email: str, name: str = "Meera Iyer"
) -> Any:
    return client.post("/api/auth/accounts", json={"email": email, "name": name}, headers=headers)


def account_of(owner: Engine, email: str) -> UUID:
    with owner.connect() as db:
        return db.execute(select(Account.id).where(Account.email == email)).scalar_one()


def accept(client: TestClient, token: str, secret: str = NEW) -> Any:
    return client.post("/api/auth/invite/accept", json={"token": token, "password": secret})


def check(client: TestClient, token: str) -> Any:
    return client.post("/api/auth/links/check", json={"token": token})


def forgot(client: TestClient, email: str, path: str = "/api/auth/password-reset") -> Any:
    return client.post(path, json={"email": email})


def reset(client: TestClient, token: str, secret: str = NEW, **factor: Any) -> Any:
    return client.post(
        "/api/auth/password-reset/complete", json={"token": token, "password": secret, **factor}
    )


def recover(client: TestClient, token: str, current: str = PASSWORD, secret: str = NEW) -> Any:
    return client.post(
        "/api/auth/recovery/complete",
        json={"token": token, "current_password": current, "password": secret},
    )


def confirm(client: TestClient, token: str) -> Any:
    return client.post("/api/auth/email-change/confirm", json={"token": token})


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json().get("code", "")


def change_links(owner: Engine, who: UUID, **values: Any) -> None:
    with owner.begin() as db:
        db.execute(update(AccountLink).where(AccountLink.account_id == who).values(**values))


def backdate(owner: Engine, who: UUID, minutes: int = 2) -> None:
    change_links(owner, who, created_at=AccountLink.created_at - timedelta(minutes=minutes))


def expire(owner: Engine, who: UUID) -> None:
    change_links(owner, who, expires_at=func.now() - timedelta(seconds=1))


def mails(owner: Engine, who: UUID, kind: EmailKind | None = None) -> list[AuthEmail]:
    query = select(AuthEmail).where(AuthEmail.account_id == who)
    if kind is not None:
        query = query.where(AuthEmail.kind == kind)
    with Session(owner) as db:
        return list(db.scalars(query.order_by(AuthEmail.created_at, AuthEmail.id)))


def links_of(owner: Engine, who: UUID) -> list[AccountLink]:
    with Session(owner) as db:
        return list(
            db.scalars(
                select(AccountLink)
                .where(AccountLink.account_id == who)
                .order_by(AccountLink.created_at, AccountLink.id)
            )
        )


def count(owner: Engine, query: str, who: UUID) -> int:
    with owner.connect() as db:
        return db.execute(text(query), {"who": who}).scalar_one()


def live_sessions(owner: Engine, who: UUID) -> int:
    return count(
        owner,
        "SELECT count(*) FROM account_sessions WHERE account_id = :who AND revoked_at IS NULL",
        who,
    )


def open_challenges(owner: Engine, who: UUID) -> int:
    return count(
        owner,
        "SELECT count(*) FROM login_challenges WHERE account_id = :who AND used_at IS NULL",
        who,
    )


async def invited(
    client: TestClient, engine: AsyncEngine, owner: Engine, tenant: UUID, name: str = "meera"
) -> tuple[str, UUID, str]:
    headers = await admin(client, engine, tenant)
    email = f"{name}-{tenant.hex}@acme.example"
    assert invite(client, headers, email).status_code == 201
    who = account_of(owner, email)
    return email, who, await link_token(engine, owner, who)


async def enrolled(
    client: TestClient, engine: AsyncEngine, tenant: UUID, name: str
) -> tuple[str, UUID, pyotp.TOTP, datetime, list[str]]:
    email = f"{name}-{tenant.hex}@acme.example"
    who = await account(engine, tenant, email)
    sign_in(client, email)
    totp, at, codes = enrol_authenticator(client)
    return email, who, totp, at, codes


async def reset_token(client: TestClient, engine: AsyncEngine, owner: Engine, email: str) -> str:
    assert forgot(client, email).status_code == 202
    return await link_token(engine, owner, account_of(owner, email))


async def pending(
    engine: AsyncEngine, owner: Engine, tenant: UUID, who: UUID, purpose: LinkPurpose
) -> str:
    new = f"new-{uuid7().hex}@acme.example" if purpose is LinkPurpose.EMAIL_CHANGE else None
    async with transaction(engine, company_of(tenant, who)) as ctx:
        await links.send_link(ctx, who, purpose, new or "asha@acme.example", "Asha")
    return await link_token(engine, owner, who)


def stepped_up(owner: Engine, client: TestClient) -> None:
    with owner.begin() as db:
        db.execute(
            update(AccountSession)
            .where(AccountSession.token_hash == digest(client.cookies[COOKIE]))
            .values(step_up_at=func.now())
        )


async def spent_while_waiting(owner: Engine, who: UUID, call: Callable[[], Any]) -> Any:
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=1) as pool, owner.connect() as db:
        db.execute(select(Account.id).where(Account.id == who).with_for_update())
        racing = loop.run_in_executor(pool, call)
        await asyncio.sleep(2)
        change_links(owner, who, failures=5)
        db.rollback()
        return await racing


async def test_an_admin_invites_and_the_email_link_carries_the_token_after_hash(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    headers = await admin(client, company_engine, tenant)
    email = f"meera-{tenant.hex}@acme.example"
    response = invite(client, headers, email.upper())
    assert response.status_code == 201
    assert response.json()["email"] == email
    who = UUID(response.json()["account_id"])
    [stored] = mails(owner, who)
    assert (stored.kind, stored.to_address) == (EmailKind.INVITE, email)
    assert f"{ORIGIN}/invite#[[token]]\n" in stored.body
    assert stored.sealed_token is not None
    [sent] = await deliver(company_engine, owner, who)
    assert re.search(rf"{ORIGIN}/invite#[A-Za-z0-9_-]{{43}}\n", sent)
    with Session(owner) as db:
        row = db.scalars(select(Account).where(Account.id == who)).one()
    assert (row.status, row.password_hash) == (AccountStatus.INVITED, None)


async def test_inviting_needs_the_accounts_invite_capability(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"plain-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, who))
    response = invite(client, csrf(client), f"x-{tenant.hex}@acme.example")
    assert problem(response) == (403, "permissions.missing")


@pytest.mark.concurrency
async def test_inviting_one_email_twice_conflicts_even_concurrently(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    headers = await admin(client, company_engine, tenant)
    email = f"twice-{tenant.hex}@acme.example"
    answers = await asyncio.gather(
        *(asyncio.to_thread(invite, client, headers, email) for _ in range(2))
    )
    assert sorted(answer.status_code for answer in answers) == [201, 409]
    assert problem(invite(client, headers, email)) == (409, "auth.email_taken")


@pytest.mark.parametrize(
    "address",
    ["Meera <meera@acme.example>", "a,b@acme.example", '"meera"@acme.example', "m @acme.example"],
)
async def test_an_invite_email_with_display_name_or_list_syntax_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, address: str
) -> None:
    headers = await admin(client, company_engine, tenant)
    assert problem(invite(client, headers, address)) == (422, "invalid")


async def test_an_invited_account_cannot_sign_in_or_hold_a_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _ = await invited(client, company_engine, owner, tenant)
    stored = await hash_password(PASSWORD)
    with owner.begin() as db:
        db.execute(update(Account).where(Account.id == who).values(password_hash=stored))
    client.cookies.clear()
    assert problem(attempt(client, email, PASSWORD)) == (401, "auth.sign_in_failed")
    use(client, await signed_in(company_engine, tenant, who))
    assert problem(client.get("/api/auth/me")) == (401, "auth.signed_out")


@pytest.mark.usefixtures("answering")
async def test_accepting_sets_the_password_activates_and_does_not_sign_in(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, token = await invited(client, company_engine, owner, tenant)
    client.cookies.clear()
    assert check(client, token).json() == {
        "purpose": "invite",
        "renewable": False,
        "methods": [],
        "factor_needed": False,
    }
    response = accept(client, token)
    assert (response.status_code, response.json()) == (200, {"next": "sign_in"})
    assert COOKIE not in response.cookies
    assert live_sessions(owner, who) == 0
    assert attempt(client, email, NEW).json() == {"next": "enrol_second_factor", "methods": []}


async def test_an_invite_link_works_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, _, token = await invited(client, company_engine, owner, tenant)
    assert accept(client, token).status_code == 200
    assert problem(accept(client, token)) == (410, "auth.link_expired")
    assert problem(check(client, token)) == (410, "auth.link_expired")


@pytest.mark.concurrency
async def test_two_concurrent_accepts_claim_the_link_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, token = await invited(client, company_engine, owner, tenant)
    answers = await asyncio.gather(*(asyncio.to_thread(accept, client, token) for _ in range(2)))
    assert sorted(answer.status_code for answer in answers) == [200, 410]
    assert events(owner, "invite.accepted") >= 1
    assert [link.used_at is not None for link in links_of(owner, who)] == [True]


async def test_an_expired_invite_renews_inside_the_window_and_answers_the_same_outside_it(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, token = await invited(client, company_engine, owner, tenant)
    backdate(owner, who)
    expire(owner, who)
    assert check(client, token).json()["renewable"] is True
    renewed = client.post("/api/auth/invite/renew", json={"token": token})
    assert (renewed.status_code, renewed.json()) == (202, {"next": "check_email"})
    assert len(mails(owner, who, EmailKind.INVITE)) == 2
    backdate(owner, who)
    expire(owner, who)
    with owner.begin() as db:
        db.execute(
            update(Account)
            .where(Account.id == who)
            .values(invited_at=func.now() - timedelta(days=14))
        )
    assert problem(check(client, token)) == (410, "auth.link_expired")
    again = client.post("/api/auth/invite/renew", json={"token": token})
    assert (again.status_code, again.json()) == (202, {"next": "check_email"})
    assert len(mails(owner, who, EmailKind.INVITE)) == 2


async def test_an_admin_resend_revokes_the_old_link_and_restarts_the_window(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, old = await invited(client, company_engine, owner, tenant)
    backdate(owner, who)
    with owner.begin() as db:
        db.execute(
            update(Account)
            .where(Account.id == who)
            .values(invited_at=func.now() - timedelta(days=13))
        )
    headers = csrf(client)
    response = client.post(f"/api/auth/accounts/{who}/invite", headers=headers)
    assert response.status_code == 202
    with owner.connect() as db:
        started = db.execute(select(Account.invited_at).where(Account.id == who)).scalar_one()
    assert started is not None
    assert datetime.now(UTC) - started < timedelta(minutes=1)
    fresh = await link_token(company_engine, owner, who)
    assert problem(accept(client, old)) == (410, "auth.link_expired")
    assert accept(client, fresh).status_code == 200
    gone = client.post(f"/api/auth/accounts/{who}/invite", headers=headers)
    assert problem(gone) == (404, "auth.no_invite")


@pytest.mark.concurrency
async def test_two_concurrent_admin_resends_send_one_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _ = await invited(client, company_engine, owner, tenant)
    backdate(owner, who)
    headers = csrf(client)
    answers = await asyncio.gather(
        *(
            asyncio.to_thread(client.post, f"/api/auth/accounts/{who}/invite", headers=headers)
            for _ in range(2)
        )
    )
    assert sorted(problem(answer) for answer in answers) == [
        (202, ""),
        (429, "auth.sent_recently"),
    ]
    assert len(mails(owner, who, EmailKind.INVITE)) == 2


async def test_a_weak_contextual_or_breached_password_is_refused_without_using_the_link(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, _, token = await invited(client, company_engine, owner, tenant)
    assert problem(accept(client, token, "too short")) == (422, "auth.weak_password")
    contextual = accept(client, token, "meera harbour lattice drifting")
    assert problem(contextual) == (422, "auth.weak_password")
    breach_range(monkeypatch, breached(NEW))
    assert problem(accept(client, token)) == (422, "auth.breached_password")
    breach_range(monkeypatch)
    assert accept(client, token).status_code == 200


async def test_an_unreachable_breach_check_accepts_and_leaves_the_password_due(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, who, token = await invited(client, company_engine, owner, tenant)
    breach_range(monkeypatch, status=503)
    assert accept(client, token).status_code == 200
    with owner.connect() as db:
        due = db.execute(select(Account.password_checked_at).where(Account.id == who))
        assert due.scalar_one() is None


async def test_forgot_password_answers_identically_for_known_unknown_disabled_and_invited_emails(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    known = f"known-{tenant.hex}@acme.example"
    disabled = f"disabled-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, known)
    off = await account(company_engine, tenant, disabled)
    with owner.begin() as db:
        db.execute(update(Account).where(Account.id == off).values(status=AccountStatus.DISABLED))
    invitee, pending_invite, _ = await invited(client, company_engine, owner, tenant, "invitee")
    client.cookies.clear()
    answers = [
        forgot(client, email)
        for email in (known, f"nobody-{tenant.hex}@acme.example", disabled, invitee)
    ]
    shapes = {
        (
            answer.status_code,
            answer.text,
            tuple((k, v) for k, v in answer.headers.items() if k != "x-request-id"),
        )
        for answer in answers
    }
    assert len(shapes) == 1
    assert answers[0].json() == {"next": "check_email"}
    assert answers[0].status_code == 202
    assert len(mails(owner, who, EmailKind.RESET)) == 1
    assert mails(owner, off) == []
    assert mails(owner, pending_invite, EmailKind.RESET) == []


async def test_forgot_password_sends_one_link_per_company_the_email_belongs_to(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"twice-{tenant.hex}@acme.example"
    first = await account(company_engine, tenant, email)
    second = await account(company_engine, await provision(company_engine), email)
    assert forgot(client, email).status_code == 202
    assert [len(mails(owner, who, EmailKind.RESET)) for who in (first, second)] == [1, 1]


async def test_forgot_password_is_throttled_silently_per_account(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"flood-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    before = events(owner, "link.throttled")
    for _ in range(6):
        assert forgot(client, email).status_code == 202
        backdate(owner, who)
    assert len(mails(owner, who, EmailKind.RESET)) == 5
    assert events(owner, "link.throttled") == before + 1


async def test_forgot_password_is_limited_silently_per_client(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"last-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    before = events(owner, "link.client_limited")
    for step in range(10):
        assert forgot(client, f"n{step}-{tenant.hex}@acme.example").status_code == 202
    last = forgot(client, email)
    assert (last.status_code, last.json()) == (202, {"next": "check_email"})
    assert mails(owner, who) == []
    assert events(owner, "link.client_limited") == before + 1


@pytest.mark.usefixtures("answering")
async def test_the_link_check_and_passkey_options_do_not_consume_the_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"key-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    sign_in(client, email)
    key = enrol_passkey(client)
    token = await reset_token(client, company_engine, owner, email)
    assert check(client, token).json() == {
        "purpose": "reset",
        "renewable": False,
        "methods": ["passkey", "recovery_code"],
        "factor_needed": True,
    }
    options = client.post("/api/auth/password-reset/passkey-options", json={"token": token})
    assert options.status_code == 200
    assert check(client, token).status_code == 200
    answer = key.sign(options.json()["options"])
    assert reset(client, token, credential=answer).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_reset_needs_a_second_factor_when_the_account_has_one(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, *_ = await enrolled(client, company_engine, tenant, "needs")
    token = await reset_token(client, company_engine, owner, email)
    assert problem(reset(client, token)) == (403, "auth.second_factor_needed")
    both = reset(client, token, code="123456", recovery_code="AAAA-BBBB-CCCC-DDDD")
    assert problem(both) == (422, "invalid")


@pytest.mark.usefixtures("answering")
async def test_a_reset_with_an_authenticator_code_signs_out_everywhere_and_never_signs_in(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "reset")
    await signed_in(company_engine, tenant, who)
    token = await reset_token(client, company_engine, owner, email)
    sign_in(client, email)
    assert (live_sessions(owner, who), open_challenges(owner, who)) == (2, 1)
    response = reset(client, token, code=totp.at(at + LATER))
    assert (response.status_code, response.json()) == (200, {"next": "sign_in"})
    assert not response.cookies.get(COOKIE)
    assert (live_sessions(owner, who), open_challenges(owner, who)) == (0, 0)
    assert len(mails(owner, who, EmailKind.CHANGED)) == 1
    assert problem(attempt(client, email, PASSWORD)) == (401, "auth.sign_in_failed")
    assert attempt(client, email, NEW).json()["next"] == "second_factor"


@pytest.mark.usefixtures("answering")
async def test_a_reset_with_a_passkey_uses_the_challenge_stored_on_the_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"stored-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    sign_in(client, email)
    key = enrol_passkey(client)
    token = await reset_token(client, company_engine, owner, email)
    challenges = count(owner, "SELECT count(*) FROM login_challenges WHERE account_id = :who", who)
    options = client.post("/api/auth/password-reset/passkey-options", json={"token": token})
    assert [link.passkey_challenge is not None for link in links_of(owner, who)] == [True]
    assert reset(client, token, credential=key.sign(options.json()["options"])).status_code == 200
    assert [link.passkey_challenge for link in links_of(owner, who)] == [None]
    after = count(owner, "SELECT count(*) FROM login_challenges WHERE account_id = :who", who)
    assert after == challenges


@pytest.mark.usefixtures("answering")
async def test_a_reset_with_a_recovery_code_uses_it_up(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_, codes = await enrolled(client, company_engine, tenant, "code")
    token = await reset_token(client, company_engine, owner, email)
    assert reset(client, token, recovery_code=codes[0]).status_code == 200
    left = count(
        owner,
        "SELECT count(*) FROM recovery_codes WHERE account_id = :who AND used_at IS NULL",
        who,
    )
    assert left == len(codes) - 1


async def test_only_a_never_enrolled_never_signed_in_account_resets_with_the_link_alone(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"fresh-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    token = await reset_token(client, company_engine, owner, email)
    assert check(client, token).json()["factor_needed"] is False
    assert reset(client, token).status_code == 200
    await signed_in(company_engine, tenant, who)
    backdate(owner, who)
    again = await reset_token(client, company_engine, owner, email)
    assert check(client, again).json()["factor_needed"] is True
    assert problem(reset(client, again, secret=PASSWORD)) == (403, "auth.second_factor_needed")


@pytest.mark.usefixtures("answering")
async def test_five_wrong_factors_end_the_link_and_the_failures_survive_the_422(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "five")
    token = await reset_token(client, company_engine, owner, email)
    before, counted = events(owner, "password_reset.second_factor_failed"), guard(owner, who)[0]
    wrong = not_the_code(totp)
    for _ in range(5):
        assert problem(reset(client, token, code=wrong)) == (422, "auth.second_factor_failed")
    assert [link.failures for link in links_of(owner, who)] == [5]
    assert events(owner, "password_reset.second_factor_failed") == before + 5
    assert guard(owner, who)[0] == counted + 5
    assert problem(reset(client, token, code=totp.at(at + LATER))) == (410, "auth.link_expired")


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_parallel_factor_guesses_on_one_link_run_at_most_five_checks(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "parallel")
    token = await reset_token(client, company_engine, owner, email)
    before = events(owner, "password_reset.second_factor_failed")
    wrong = not_the_code(totp)
    codes = [wrong] * 10 + [totp.at(at + LATER)]
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=len(codes)) as pool, owner.connect() as db:
        db.execute(select(Account.id).where(Account.id == who).with_for_update())
        racing = [
            loop.run_in_executor(pool, lambda code=code: reset(client, token, code=code))
            for code in codes
        ]
        await asyncio.sleep(2)
        db.rollback()
        answers = await asyncio.gather(*racing)
    assert [link.failures <= 5 for link in links_of(owner, who)] == [True]
    assert events(owner, "password_reset.second_factor_failed") <= before + 5
    assert {problem(answer) for answer in answers[:-1]} == {(422, "auth.second_factor_failed")}
    assert problem(answers[-1]) in {(200, ""), (422, "auth.second_factor_failed")}


@pytest.mark.usefixtures("answering")
async def test_a_spent_link_does_not_consume_the_authenticator_step(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "spent")
    token = await reset_token(client, company_engine, owner, email)
    change_links(owner, who, failures=5)
    right = totp.at(at + LATER)
    assert problem(reset(client, token, code=right)) == (410, "auth.link_expired")
    sign_in(client, email)
    assert client.post("/api/auth/sign-in/totp", json={"code": right}).status_code == 200


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_a_link_spent_while_the_reset_waits_for_the_lock_runs_no_factor_check(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "late")
    token = await reset_token(client, company_engine, owner, email)
    right = totp.at(at + LATER)
    answer = await spent_while_waiting(owner, who, lambda: reset(client, token, code=right))
    assert problem(answer) == (422, "auth.second_factor_failed")
    assert [link.failures for link in links_of(owner, who)] == [5]
    sign_in(client, email)
    assert client.post("/api/auth/sign-in/totp", json={"code": right}).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_reset_works_while_password_guessing_keeps_the_account_waiting(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "waiting")
    set_guard(owner, tenant, who, 9, datetime.now(UTC) + timedelta(minutes=30))
    token = await reset_token(client, company_engine, owner, email)
    assert reset(client, token, code=totp.at(at + LATER)).status_code == 200
    assert guard(owner, who) == (0, None)


@pytest.mark.usefixtures("answering")
async def test_a_reset_clears_the_wait_and_re_enables_a_disabled_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled(client, company_engine, tenant, "disabled")
    set_guard(owner, tenant, who, 50, datetime.now(UTC) + timedelta(hours=1))
    client.cookies.clear()
    assert problem(attempt(client, email, PASSWORD)) == (401, "auth.sign_in_failed")
    token = await reset_token(client, company_engine, owner, email)
    assert reset(client, token, code=totp.at(at + LATER)).status_code == 200
    assert attempt(client, email, NEW).status_code == 200


async def test_reset_factor_guesses_stop_after_ten_links_a_day(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"daily-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    for _ in range(11):
        assert forgot(client, email).status_code == 202
        backdate(owner, who, minutes=61)
    assert len(mails(owner, who, EmailKind.RESET)) == 10


async def test_a_reset_link_lives_thirty_minutes(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"short-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    token = await reset_token(client, company_engine, owner, email)
    [link] = links_of(owner, who)
    assert abs(link.expires_at - link.created_at - timedelta(minutes=30)) < timedelta(seconds=5)
    expire(owner, who)
    assert problem(reset(client, token)) == (410, "auth.link_expired")


async def test_a_newer_reset_link_revokes_the_older(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"newer-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    older = await reset_token(client, company_engine, owner, email)
    backdate(owner, who)
    newer = await reset_token(client, company_engine, owner, email)
    assert problem(check(client, older)) == (410, "auth.link_expired")
    assert check(client, newer).status_code == 200


async def test_a_link_of_one_purpose_cannot_complete_another(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, _, invitation = await invited(client, company_engine, owner, tenant)
    email = f"other-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    resetting = await reset_token(client, company_engine, owner, email)
    for token, wrong in (
        (invitation, [reset, confirm, recover]),
        (resetting, [accept, confirm, recover]),
    ):
        for complete in wrong:
            assert problem(complete(client, token)) == (410, "auth.link_expired")
    assert accept(client, invitation).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_code_used_for_a_reset_cannot_also_sign_in(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, _, totp, at, _ = await enrolled(client, company_engine, tenant, "replay")
    token = await reset_token(client, company_engine, owner, email)
    right = totp.at(at + LATER)
    assert reset(client, token, code=right).status_code == 200
    assert attempt(client, email, NEW).status_code == 200
    replayed = client.post("/api/auth/sign-in/totp", json={"code": right})
    assert problem(replayed) == (401, "auth.second_factor_failed")


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_a_sign_in_racing_a_reset_leaves_no_session_on_the_old_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, codes = await enrolled(client, company_engine, tenant, "racing")
    token = await reset_token(client, company_engine, owner, email)

    def old_password() -> list[int]:
        first = attempt(client, email, PASSWORD)
        second = client.post("/api/auth/sign-in/totp", json={"code": totp.at(at + LATER)})
        return [first.status_code, second.status_code]

    answers = await asyncio.gather(
        asyncio.to_thread(old_password),
        asyncio.to_thread(lambda: [reset(client, token, recovery_code=codes[0]).status_code]),
    )
    assert answers[1] == [200]
    assert 409 not in answers[0]
    assert (live_sessions(owner, who), open_challenges(owner, who)) == (0, 0)


@pytest.mark.usefixtures("answering")
async def test_recovery_removes_every_second_factor_and_session_and_never_signs_in(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "lost")
    with owner.begin() as db:
        db.execute(
            insert(Passkey).values(
                id=uuid7(),
                tenant_id=tenant,
                account_id=who,
                credential_id=b"lost key",
                public_key=b"public",
                sign_count=0,
                name="Old phone",
            )
        )
    sign_in(client, email)
    assert forgot(client, email, "/api/auth/recovery").json() == {"next": "check_email"}
    token = await link_token(company_engine, owner, who)
    assert check(client, token).json()["purpose"] == "recovery"
    before = events(owner, "recovery.completed")
    response = recover(client, token)
    assert (response.status_code, response.json()) == (200, {"next": "sign_in"})
    assert not response.cookies.get(COOKIE)
    for model in (TotpCredential, Passkey, RecoveryCode):
        with owner.connect() as db:
            left = db.execute(select(func.count()).where(model.account_id == who)).scalar_one()
        assert left == 0
    assert (live_sessions(owner, who), open_challenges(owner, who)) == (0, 0)
    assert events(owner, "recovery.completed") == before + 1
    assert len(mails(owner, who, EmailKind.SECOND_FACTORS_REMOVED)) == 1
    assert problem(attempt(client, email, PASSWORD)) == (401, "auth.sign_in_failed")
    assert attempt(client, email, NEW).json() == {"next": "enrol_second_factor", "methods": []}


def untouched(owner: Engine, who: UUID) -> tuple[int, int, int, list[int]]:
    methods = count(owner, "SELECT count(*) FROM totp_credentials WHERE account_id = :who", who)
    failures = [link.failures for link in links_of(owner, who)]
    return methods, live_sessions(owner, who), guard(owner, who)[0], failures


@pytest.mark.usefixtures("answering")
async def test_recovery_needs_a_new_password_that_differs_from_the_current_one(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "nonew")
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    before = untouched(owner, who)
    bare = {"token": token, "current_password": PASSWORD}
    assert problem(client.post("/api/auth/recovery/complete", json=bare)) == (422, "invalid")
    assert problem(recover(client, token, secret=PASSWORD)) == (422, "auth.same_password")
    assert untouched(owner, who) == before
    assert attempt(client, email, PASSWORD).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_weak_contextual_or_breached_new_password_is_refused_and_nothing_is_removed(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "weaknew")
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    before = untouched(owner, who)
    assert problem(recover(client, token, secret="too short")) == (422, "auth.weak_password")
    contextual = recover(client, token, secret="asha harbour lattice drifting")
    assert problem(contextual) == (422, "auth.weak_password")
    breach_range(monkeypatch, breached(NEW))
    assert problem(recover(client, token)) == (422, "auth.breached_password")
    assert untouched(owner, who) == before
    breach_range(monkeypatch)
    assert recover(client, token).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_recovery_clears_the_sign_in_guard_like_a_reset(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "cleared")
    set_guard(owner, tenant, who, 3)
    client.cookies.clear()
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    assert recover(client, token).status_code == 200
    assert guard(owner, who) == (0, None)


@pytest.mark.usefixtures("answering")
async def test_a_recovery_with_a_wrong_password_is_refused_and_counted(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "wrongpw")
    client.cookies.clear()
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    counted = guard(owner, who)[0]
    for _ in range(5):
        assert problem(recover(client, token, WRONG)) == (422, "auth.wrong_password")
    assert [link.failures for link in links_of(owner, who)] == [5]
    assert guard(owner, who)[0] == counted + 5
    assert problem(recover(client, token)) == (410, "auth.link_expired")
    assert live_sessions(owner, who) == 1
    methods = count(owner, "SELECT count(*) FROM totp_credentials WHERE account_id = :who", who)
    assert methods == 1


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_a_link_spent_while_the_recovery_waits_for_the_lock_removes_nothing(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "latecomer")
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    answer = await spent_while_waiting(owner, who, lambda: recover(client, token))
    assert problem(answer) == (422, "auth.wrong_password")
    assert [link.failures for link in links_of(owner, who)] == [5]
    methods = count(owner, "SELECT count(*) FROM totp_credentials WHERE account_id = :who", who)
    assert (methods, live_sessions(owner, who)) == (1, 1)
    assert attempt(client, email, PASSWORD).status_code == 200


@pytest.mark.parametrize("failures", [20, 50])
@pytest.mark.usefixtures("answering")
async def test_recovery_is_refused_while_the_password_waits_or_is_disabled(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine, failures: int
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "guarded")
    set_guard(owner, tenant, who, failures, datetime.now(UTC) + timedelta(hours=1))
    client.cookies.clear()
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    assert problem(recover(client, token)) == (429, "auth.wait")
    methods = count(owner, "SELECT count(*) FROM totp_credentials WHERE account_id = :who", who)
    assert (methods, live_sessions(owner, who), guard(owner, who)[0]) == (1, 1, failures)


@pytest.mark.usefixtures("answering")
async def test_a_recovery_link_works_once_and_expires(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "once")
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    [link] = links_of(owner, who)
    assert abs(link.expires_at - link.created_at - timedelta(hours=24)) < timedelta(seconds=5)
    assert recover(client, token).status_code == 200
    assert problem(recover(client, token)) == (410, "auth.link_expired")
    backdate(owner, who)
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    later = await link_token(company_engine, owner, who)
    expire(owner, who)
    assert problem(recover(client, later)) == (410, "auth.link_expired")


async def test_recovery_answers_identically_for_known_and_unknown_emails(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"known-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    known = forgot(client, email, "/api/auth/recovery")
    unknown = forgot(client, f"none-{tenant.hex}@acme.example", "/api/auth/recovery")
    assert (
        (known.status_code, known.text)
        == (unknown.status_code, unknown.text)
        == (
            202,
            '{"next":"check_email"}',
        )
    )
    assert len(mails(owner, who, EmailKind.RECOVERY)) == 1


@pytest.mark.usefixtures("answering")
async def test_an_admins_recovery_request_sends_a_notice_not_a_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "adminlost")
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    before = events(owner, "recovery.refused")
    assert forgot(client, email, "/api/auth/recovery").json() == {"next": "check_email"}
    assert links_of(owner, who) == []
    [notice] = mails(owner, who, EmailKind.RECOVERY_REFUSED)
    assert notice.sealed_token is None
    assert "another administrator" in notice.body
    assert events(owner, "recovery.refused") == before + 1
    assert problem(forgot(client, email, "/api/auth/recovery")) == (202, "")
    assert len(mails(owner, who, EmailKind.RECOVERY_REFUSED)) == 1


@pytest.mark.usefixtures("answering")
async def test_a_recovery_link_issued_before_promotion_is_refused_at_completion(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "promoted")
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    before = untouched(owner, who)
    stranger = TestClient(client.app, base_url="https://testserver")
    for _ in range(2):
        assert problem(recover(stranger, token)) == (410, "auth.link_expired")
    assert untouched(owner, who) == before
    assert check(client, token).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_non_admin_recovery_is_unaffected(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "leadlost")
    await join_role(company_engine, tenant, who, BuiltinRole.LEAD)
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    assert recover(client, token).status_code == 200
    assert mails(owner, who, EmailKind.RECOVERY_REFUSED) == []


@pytest.mark.usefixtures("answering")
async def test_a_password_change_revokes_every_open_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, totp, at, _ = await enrolled(client, company_engine, tenant, "revokes")
    change = await pending(company_engine, owner, tenant, who, LinkPurpose.EMAIL_CHANGE)
    resetting = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    response = client.post(
        "/api/auth/password",
        json={"current_password": PASSWORD, "password": NEW},
        headers=csrf(client),
    )
    assert response.status_code == 200
    for token in (change, resetting):
        assert problem(check(client, token)) == (410, "auth.link_expired")
    change = await pending(company_engine, owner, tenant, who, LinkPurpose.EMAIL_CHANGE)
    backdate(owner, who)
    resetting = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    assert reset(client, resetting, PASSWORD, code=totp.at(at + LATER)).status_code == 200
    assert problem(check(client, change)) == (410, "auth.link_expired")


@pytest.mark.parametrize("factor", ["totp", "passkey"])
@pytest.mark.usefixtures("answering")
async def test_every_second_factor_change_revokes_every_open_link(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine, factor: str
) -> None:
    email = f"{factor}-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    token = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    sign_in(client, email)
    if factor == "totp":
        enrol_authenticator(client)
    else:
        enrol_passkey(client)
    assert problem(check(client, token)) == (410, "auth.link_expired")


async def test_a_revoked_link_fails_a_claim_whose_request_clock_is_earlier(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"clock-{tenant.hex}@acme.example")
    await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    [link] = links_of(owner, who)
    earlier = datetime.now(UTC)
    async with transaction(company_engine, company_of(tenant, who)) as ctx:
        await revoke_links(ctx, who)
    later = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("tests.clock"), tenant_id=tenant, now=earlier
    )
    async with transaction(company_engine, later) as ctx:
        assert await links._claim(ctx, link.id, LinkPurpose.RESET) is None


async def test_email_change_needs_a_recent_step_up(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"step-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, who))
    response = client.post(
        "/api/auth/email-change", json={"email": "new@acme.example"}, headers=csrf(client)
    )
    assert problem(response) == (401, "auth.step_up_required")


async def change_email(client: TestClient, owner: Engine, new: str) -> Any:
    stepped_up(owner, client)
    return client.post("/api/auth/email-change", json={"email": new}, headers=csrf(client))


async def test_email_change_mails_only_the_new_address_and_changes_nothing_until_confirmed(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    old, new = f"old-{tenant.hex}@acme.example", f"new-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, old)
    use(client, await signed_in(company_engine, tenant, who))
    response = await change_email(client, owner, new.upper())
    assert (response.status_code, response.json()) == (202, {"next": "check_email"})
    [sent] = mails(owner, who)
    assert (sent.kind, sent.to_address) == (EmailKind.EMAIL_CHANGE, new)
    assert f"{ORIGIN}/confirm-email#[[token]]" in sent.body
    assert forgot(client, new).status_code == 202
    assert forgot(client, old).status_code == 202
    assert [mail.to_address for mail in mails(owner, who, EmailKind.RESET)] == [old]


async def test_confirming_changes_the_email_and_notifies_the_old_address(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    old, new = f"was-{tenant.hex}@acme.example", f"now-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, old)
    use(client, await signed_in(company_engine, tenant, who))
    await change_email(client, owner, new)
    token = await link_token(company_engine, owner, who)
    response = confirm(client, token)
    assert (response.status_code, response.json()) == (200, {"next": "email_changed"})
    [notice] = mails(owner, who, EmailKind.EMAIL_CHANGED)
    assert notice.to_address == old
    assert new in notice.body
    client.cookies.clear()
    assert attempt(client, new, PASSWORD).status_code == 200
    assert problem(attempt(client, old, PASSWORD)) == (401, "auth.sign_in_failed")


async def test_signing_out_everywhere_revokes_a_pending_email_change(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"hijacked-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, who))
    await change_email(client, owner, f"elsewhere-{tenant.hex}@acme.example")
    token = await link_token(company_engine, owner, who)
    assert client.post("/api/auth/sign-out-everywhere", headers=csrf(client)).status_code == 200
    assert problem(confirm(client, token)) == (410, "auth.link_expired")


async def test_a_taken_or_unchanged_address_answers_the_same_and_sends_nothing(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    mine, theirs = f"mine-{tenant.hex}@acme.example", f"theirs-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, mine)
    await account(company_engine, tenant, theirs)
    use(client, await signed_in(company_engine, tenant, who))
    before = events(owner, "email_change.refused")
    for address in (theirs, mine):
        response = await change_email(client, owner, address)
        assert (response.status_code, response.json()) == (202, {"next": "check_email"})
    assert mails(owner, who) == []
    assert events(owner, "email_change.refused") == before + 2


@pytest.mark.concurrency
async def test_two_accounts_confirming_one_address_one_conflicts(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    wanted = f"wanted-{tenant.hex}@acme.example"
    tokens = []
    for name in ("first", "second"):
        who = await account(company_engine, tenant, f"{name}-{tenant.hex}@acme.example")
        use(client, await signed_in(company_engine, tenant, who))
        assert (await change_email(client, owner, wanted)).status_code == 202
        tokens.append(await link_token(company_engine, owner, who))
    answers = await asyncio.gather(*(asyncio.to_thread(confirm, client, token) for token in tokens))
    assert sorted(problem(answer) for answer in answers) == [(200, ""), (409, "auth.email_taken")]


async def test_link_by_token_runs_only_in_the_anonymous_scope(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests.link"), tenant_id=tenant)
    with pytest.raises(DBAPIError) as refused:
        async with transaction(company_engine, ctx) as scoped:
            await scoped.db.execute(links.LINK, {"hash": b"x"})
    assert getattr(refused.value.orig, "sqlstate", None) == "42501"


async def test_link_by_token_ignores_suspended_companies(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"paused-{tenant.hex}@acme.example")
    token = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    assert check(client, token).status_code == 200
    with owner.begin() as db:
        db.execute(
            text("UPDATE tenants SET status = 'suspended', suspended_at = now() WHERE id = :id"),
            {"id": tenant},
        )
    assert problem(check(client, token)) == (410, "auth.link_expired")
