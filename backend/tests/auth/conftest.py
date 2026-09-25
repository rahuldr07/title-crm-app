from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid7

import pyotp
import pytest
import tink
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.main import create_app
from titlecrm.modules.auth.flows import digest, issue_session
from titlecrm.modules.auth.models import Account, AccountSession, SignInGuard
from titlecrm.modules.auth.passwords import hash_password

PASSWORD = "lantern orbit mangrove quietly"
WRONG = "not the password at all"
ORIGIN = "https://app.titlecrm.example"
RP_ID = "app.titlecrm.example"


def master_keyset() -> str:
    master = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    return keysets.serialize(master, secret_key_access.TOKEN)


@pytest.fixture
def client(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    monkeypatch.setenv("TITLECRM_ALLOWED_ORIGINS", f'["{ORIGIN}"]')
    monkeypatch.setenv("TITLECRM_PASSKEY_RP_ID", RP_ID)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
    settings.cache_clear()
    crypto.master.cache_clear()
    with TestClient(create_app(), base_url="https://testserver") as served:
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


async def signed_in(engine: AsyncEngine, tenant: UUID, who: UUID) -> str:
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(who), tenant_id=tenant)
    async with transaction(engine, ctx) as scoped:
        return await issue_session(scoped, who, "password+totp", "pytest")


def events(owner: Engine, kind: str) -> int:
    with owner.connect() as db:
        return db.execute(
            text("SELECT count(*) FROM security_events WHERE kind = :kind"), {"kind": kind}
        ).scalar_one()


def attempt(client: TestClient, email: str, secret: str = WRONG) -> Any:
    return client.post("/api/auth/sign-in/password", json={"email": email, "password": secret})


async def enrolled(
    client: TestClient, engine: AsyncEngine, tenant: UUID, name: str
) -> tuple[str, UUID, pyotp.TOTP, datetime]:
    email = f"{name}-{tenant.hex}@acme.example"
    who = await account(engine, tenant, email)
    assert attempt(client, email, PASSWORD).status_code == 200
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
