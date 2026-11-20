import hashlib
import re
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from typing import Any, cast, override
from uuid import UUID, uuid7

import httpx2
import pyotp
import pytest
import tink
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.conftest import clear_limits, provision
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Resolved, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.infrastructure import email, pwned
from titlecrm.main import create_app
from titlecrm.modules.auth import jobs
from titlecrm.modules.auth.challenges import email_code_digest
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE
from titlecrm.modules.auth.flows import Browser, digest, issue_session
from titlecrm.modules.auth.models import (
    Account,
    AccountSession,
    AuthEmail,
    SignInGuard,
    SignInPolicy,
)
from titlecrm.modules.auth.passwords import hash_password

PASSWORD = "lantern orbit mangrove quietly"
WRONG = "not the password at all"
ORIGIN = "https://app.titlecrm.example"
RP_ID = "app.titlecrm.example"
PADDING = "0000000000000000000000000000000000A:0\r\n"


def master_keyset() -> str:
    master = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    return keysets.serialize(master, secret_key_access.TOKEN)


async def require_second_factor(
    engine: AsyncEngine, tenant: UUID, required: bool = True, email_codes: bool = False
) -> None:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests.policy"), tenant_id=tenant)
    async with transaction(engine, ctx) as scoped:
        await scoped.db.execute(
            insert(SignInPolicy)
            .values(
                id=uuid7(),
                tenant_id=tenant,
                second_factor_required=required,
                email_code_new_devices=email_codes,
            )
            .on_conflict_do_update(
                constraint="uq_sign_in_policies_tenant_id",
                set_={"second_factor_required": required, "email_code_new_devices": email_codes},
            )
        )


@pytest.fixture
async def tenant(company_engine: AsyncEngine) -> UUID:
    made = await provision(company_engine)
    await require_second_factor(company_engine, made)
    return made


@pytest.fixture
async def relaxed(company_engine: AsyncEngine) -> UUID:
    made = await provision(company_engine)
    await require_second_factor(company_engine, made, required=False)
    return made


@pytest.fixture
async def coded(company_engine: AsyncEngine) -> UUID:
    return await provision(company_engine)


@pytest.fixture
def client(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    monkeypatch.setenv("TITLECRM_ALLOWED_ORIGINS", f'["{ORIGIN}"]')
    monkeypatch.setenv("TITLECRM_PASSKEY_RP_ID", RP_ID)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
    monkeypatch.setenv("TITLECRM_APP_BASE_URL", ORIGIN)
    settings.cache_clear()
    crypto.master.cache_clear()
    with CodeAnsweringClient(create_app(), base_url="https://testserver") as served:
        yield served
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


async def account(engine: AsyncEngine, tenant: UUID, email: str) -> UUID:
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)
    async with transaction(engine, ctx) as scoped:
        made = Account(
            id=uuid7(),
            tenant_id=tenant,
            email=email,
            name="Asha Rao",
            password_hash=await hash_password(PASSWORD),
        )
        scoped.db.add(made)
    return made.id


async def signed_in(
    engine: AsyncEngine, tenant: UUID, who: UUID, method: str = "password+totp"
) -> str:
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(who), tenant_id=tenant)
    async with transaction(engine, ctx) as scoped:
        raw, _ = await issue_session(scoped, who, method, Browser("pytest"))
        return raw


def events(owner: Engine, kind: str) -> int:
    with owner.connect() as db:
        return db.execute(
            text("SELECT count(*) FROM security_events WHERE kind = :kind"), {"kind": kind}
        ).scalar_one()


OWNERS: list[Engine] = []
ANSWERS: list[Callable[[httpx2.Request], httpx2.Response]] = []
FORCED_CODE = "000000"


class CodeAnsweringClient(TestClient):
    answering = False

    @override
    def request(self, method: str, url: Any, **options: Any) -> Any:
        response = super().request(method, url, **options)
        if (
            self.answering
            and str(url) == "/api/auth/sign-in/password"
            and response.status_code == 200
            and response.json().get("next") == "email_code"
            and strict_without_codes(OWNERS[0], self)
        ):
            answered = super().request(
                "POST", "/api/auth/sign-in/email-code", json={"code": FORCED_CODE}
            )
            return httpx2.Response(
                answered.status_code,
                json={"next": answered.json()["next"], "methods": []},
                request=answered.request,
            )
        return response


@pytest.fixture
def answering(client: TestClient) -> None:
    cast(CodeAnsweringClient, client).answering = True


def attempt(client: TestClient, email: str, secret: str = WRONG) -> Any:
    return client.post("/api/auth/sign-in/password", json={"email": email, "password": secret})


def strict_without_codes(owner: Engine, client: TestClient) -> bool:
    with owner.begin() as db:
        row = db.execute(
            text(
                "SELECT c.id, p.second_factor_required, p.email_code_new_devices"
                " FROM login_challenges c JOIN sign_in_policies p ON p.tenant_id = c.tenant_id"
                " WHERE c.token_hash = :hash"
            ),
            {"hash": digest(client.cookies[CHALLENGE_COOKIE])},
        ).one_or_none()
        if row is None or not row.second_factor_required or row.email_code_new_devices:
            return False
        db.execute(
            text(
                "UPDATE login_challenges SET email_code_hash = :hash, email_code_sent_at = now()"
                " WHERE id = :id"
            ),
            {"hash": email_code_digest(row.id, FORCED_CODE), "id": row.id},
        )
    return True


async def past_email_code(client: TestClient, engine: AsyncEngine, who: UUID, response: Any) -> Any:
    if response.status_code != 200 or response.json().get("next") != "email_code":
        return response
    texts = await deliver(engine, OWNERS[0], who)
    found = re.search(r"sign-in code is (\d{6})", texts[-1])
    assert found is not None
    return client.post("/api/auth/sign-in/email-code", json={"code": found[1]})


async def enrolled(
    client: TestClient, engine: AsyncEngine, tenant: UUID, name: str
) -> tuple[str, UUID, pyotp.TOTP, datetime]:
    email = f"{name}-{tenant.hex}@acme.example"
    who = await account(engine, tenant, email)
    passed = await past_email_code(client, engine, who, attempt(client, email, PASSWORD))
    assert passed.json()["next"] == "enrol_second_factor"
    totp = pyotp.TOTP(client.post("/api/auth/enrol/totp").json()["secret"])
    at = datetime.now(UTC)
    assert (
        client.post("/api/auth/enrol/totp/confirm", json={"code": totp.at(at)}).status_code == 200
    )
    return email, who, totp, at


def csrf(client: TestClient) -> dict[str, str]:
    return {"x-csrf-token": client.get("/api/auth/csrf").json()["token"]}


def session_of(owner: Engine, raw: str) -> UUID:
    with owner.connect() as db:
        return db.execute(
            select(AccountSession.id).where(AccountSession.token_hash == digest(raw))
        ).scalar_one()


def guard(owner: Engine, who: UUID) -> tuple[int, datetime | None]:
    with owner.connect() as db:
        row = db.execute(
            select(SignInGuard.failures, SignInGuard.wait_until).where(
                SignInGuard.account_id == who
            )
        ).one_or_none()
    return (0, None) if row is None else (row.failures, row.wait_until)


def set_guard(
    owner: Engine, tenant: UUID, who: UUID, failures: int, wait_until: datetime | None = None
) -> None:
    with owner.begin() as db:
        db.execute(
            insert(SignInGuard)
            .values(
                id=uuid7(),
                tenant_id=tenant,
                account_id=who,
                failures=failures,
                wait_until=wait_until,
            )
            .on_conflict_do_update(
                index_elements=["tenant_id", "account_id"],
                set_={"failures": failures, "wait_until": wait_until},
            )
        )


def latest_answer(request: httpx2.Request) -> httpx2.Response:
    return ANSWERS[-1](request)


def breach_range(
    monkeypatch: pytest.MonkeyPatch, body: str = PADDING, status: int = 200
) -> list[str]:
    seen: list[str] = []

    def answer(request: httpx2.Request) -> httpx2.Response:
        seen.append(str(request.url))
        return httpx2.Response(status, text=body)

    ANSWERS[:] = [answer]
    monkeypatch.setattr(pwned, "TRANSPORT", httpx2.MockTransport(latest_answer))
    return seen


def breached(password: str) -> str:
    found = hashlib.sha1(password.encode(), usedforsecurity=False).hexdigest().upper()
    return f"{found[5:]}:42\r\n{PADDING}"


@pytest.fixture(autouse=True)
def offline(monkeypatch: pytest.MonkeyPatch, owner: Engine) -> list[str]:
    email.OUTBOX.clear()
    clear_limits(owner)
    OWNERS[:] = [owner]
    monkeypatch.setattr(
        email, "TRANSPORT", httpx2.MockTransport(lambda request: httpx2.Response(503))
    )
    return breach_range(monkeypatch)


def grant(client: TestClient, *capabilities: str) -> None:
    async def resolve(ctx: RequestContext) -> Resolved:
        return Resolved(frozenset(capabilities))

    cast(FastAPI, client.app).state.resolve = resolve


def use(client: TestClient, raw: str) -> None:
    client.cookies.clear()
    client.cookies.set(COOKIE, raw)


async def deliver(engine: AsyncEngine, owner: Engine, who: UUID) -> list[str]:
    with owner.connect() as db:
        rows = db.execute(
            select(AuthEmail.id, AuthEmail.tenant_id)
            .where(AuthEmail.account_id == who, AuthEmail.sent_at.is_(None))
            .order_by(AuthEmail.created_at, AuthEmail.id)
        ).all()
    before = len(email.OUTBOX)
    for row in rows:
        ctx = RequestContext(
            scope=Scope.TENANT, actor=SystemActor("auth.send_email"), tenant_id=row.tenant_id
        )
        await jobs.send_email(Work(ctx, engine), row.id)
    return [message.text for message in list(email.OUTBOX)[before:]]


async def link_token(engine: AsyncEngine, owner: Engine, who: UUID) -> str:
    texts = await deliver(engine, owner, who)
    found = re.search(r"#(\S+)", texts[-1])
    assert found is not None
    return found[1]
