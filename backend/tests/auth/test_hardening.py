from datetime import timedelta
from uuid import UUID, uuid7

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, insert, select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    account,
    csrf,
    enrolled,
    link_token,
    signed_in,
    use,
)
from tests.auth.test_admin_revoke import sign_in_as, sign_out
from tests.auth.test_links import enrolled as enrolled_with_codes
from tests.auth.test_links import (
    forgot,
    recover,
    reset,
    reset_token,
)
from tests.auth.test_password_change import change
from tests.auth.test_reauthentication import away, unlock
from titlecrm.core.database import transaction
from titlecrm.core.devices import clean_user_agent
from titlecrm.core.middleware import ORIGIN, Origin, client_address
from titlecrm.core.security import record
from titlecrm.modules.auth.dependencies import COOKIE, DEVICE_COOKIE
from titlecrm.modules.auth.flows import Browser, company_of, digest, issue_session
from titlecrm.modules.auth.models import AccountSession, KnownDevice
from titlecrm.modules.permissions.models import BuiltinRole


def devices(owner: Engine, who: UUID) -> int:
    with owner.connect() as db:
        return db.execute(
            select(func.count()).select_from(KnownDevice).where(KnownDevice.account_id == who)
        ).scalar_one()


def trust(owner: Engine, tenant: UUID, who: UUID, raw: str) -> None:
    with owner.begin() as db:
        db.execute(
            insert(KnownDevice).values(
                id=uuid7(),
                tenant_id=tenant,
                account_id=who,
                token_hash=digest(raw),
                failures=0,
                last_used_at=func.now(),
            )
        )


@pytest.mark.usefixtures("answering")
async def test_a_password_reset_forgets_every_known_device(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at, _ = await enrolled_with_codes(client, company_engine, tenant, "forget")
    trust(owner, tenant, who, "an attacker's browser")
    assert devices(owner, who) == 2
    token = await reset_token(client, company_engine, owner, email)
    assert reset(client, token, code=totp.at(at + timedelta(seconds=30))).status_code == 200
    assert devices(owner, who) == 0


@pytest.mark.usefixtures("answering")
async def test_recovery_forgets_every_known_device(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled_with_codes(client, company_engine, tenant, "lostall")
    trust(owner, tenant, who, "an attacker's browser")
    assert devices(owner, who) == 2
    assert forgot(client, email, "/api/auth/recovery").status_code == 202
    token = await link_token(company_engine, owner, who)
    assert recover(client, token).status_code == 200
    assert devices(owner, who) == 0


async def test_an_admin_sign_out_forgets_every_known_device(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    target = await account(company_engine, tenant, f"target-{tenant.hex}@acme.example")
    trust(owner, tenant, target, "an attacker's browser")
    headers = await sign_in_as(client, company_engine, tenant, BuiltinRole.ADMIN)
    assert sign_out(client, target, headers)[0] == 200
    assert devices(owner, target) == 0


async def test_changing_your_password_forgets_every_device_but_your_own(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "keepmine")
    trust(owner, tenant, who, "an attacker's browser")
    assert devices(owner, who) == 2
    assert change(client).status_code == 200
    with owner.connect() as db:
        left = list(
            db.execute(
                select(KnownDevice.token_hash).where(KnownDevice.account_id == who)
            ).scalars()
        )
    assert left == [digest(client.cookies[DEVICE_COOKIE])]


async def test_signing_out_everywhere_still_keeps_only_this_device(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "everywhere")
    trust(owner, tenant, who, "an attacker's browser")
    done = client.post("/api/auth/sign-out-everywhere", headers=csrf(client))
    assert done.status_code == 200
    with owner.connect() as db:
        left = list(
            db.execute(
                select(KnownDevice.token_hash).where(KnownDevice.account_id == who)
            ).scalars()
        )
    assert left == [digest(client.cookies[DEVICE_COOKIE])]


def test_a_scoped_or_mapped_ipv6_address_is_stored_as_a_plain_address() -> None:
    def seen(host: str) -> str | None:
        return client_address({"type": "http", "client": (host, 5000)})

    assert seen("fe80::1%eth0") == "fe80::1"
    assert seen("::ffff:1.2.3.4") == "1.2.3.4"
    assert seen("2001:db8::7") == "2001:db8::7"
    assert seen("203.0.113.9") == "203.0.113.9"
    assert seen("not an address") is None


async def test_a_scoped_address_does_not_break_the_security_log(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"scoped-{tenant.hex}@acme.example")
    token = ORIGIN.set(Origin("req_x", client_address({"client": ("fe80::1%eth0", 1)}), "pytest"))
    try:
        async with transaction(company_engine, company_of(tenant, who)) as ctx:
            await record(ctx, "sign_in.password_ok", who)
    finally:
        ORIGIN.reset(token)


def test_a_user_agent_is_capped_and_stripped_of_control_characters() -> None:
    assert clean_user_agent(None) is None
    assert clean_user_agent("Mozilla/5.0\x00\x07 (X11)\x7f\u0085") == "Mozilla/5.0 (X11)"
    assert clean_user_agent("a" * 2000) == "a" * 512
    assert clean_user_agent("\x01\x02") is None


async def test_a_stored_user_agent_is_capped_and_cleaned(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"agent-{tenant.hex}@acme.example")
    async with transaction(company_engine, company_of(tenant, who)) as ctx:
        raw, _ = await issue_session(
            ctx, who, "password", Browser("Chrome/1\x00\x1b[31m" + "z" * 5000)
        )
    with owner.connect() as db:
        stored = db.execute(
            select(AccountSession.user_agent).where(AccountSession.token_hash == digest(raw))
        ).scalar_one()
    assert stored is not None
    assert len(stored) == 512
    assert stored.startswith("Chrome/1[31m")
    assert "\x00" not in stored
    assert "\x1b" not in stored


async def test_a_successful_unlock_does_not_use_up_the_sessions_tries(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"unlocks-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, who, "password"))
    for _ in range(7):
        away(owner, client)
        unlocked = unlock(client)
        assert unlocked.status_code == 200
        use(client, unlocked.cookies[COOKIE])
        assert reauth_failures(owner, client.cookies[COOKIE]) == 0
    assert client.get("/api/auth/me").status_code == 200


def reauth_failures(owner: Engine, raw: str) -> int:
    with owner.connect() as db:
        return db.execute(
            select(AccountSession.reauth_failures).where(AccountSession.token_hash == digest(raw))
        ).scalar_one()
