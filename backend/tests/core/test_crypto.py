import asyncio
from collections.abc import Iterator
from uuid import UUID, uuid7

import pytest
import tink
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.conftest import provision
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.crypto import fingerprint, seal, unseal
from titlecrm.core.database import transaction
from titlecrm.core.models import CompanyKeyset
from titlecrm.main import create_app

ROW = UUID("01a0d9d2-0000-7000-8000-000000000001")


def forget() -> None:
    crypto._handles.clear()


@pytest.fixture
def keys(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    master = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", keysets.serialize(master, secret_key_access.TOKEN))
    settings.cache_clear()
    crypto.master.cache_clear()
    yield
    settings.cache_clear()
    crypto.master.cache_clear()
    forget()


async def sealed(engine: AsyncEngine, ctx: RequestContext, value: str, row: UUID = ROW) -> bytes:
    async with transaction(engine, ctx) as scoped:
        return await seal(scoped, value, "staff", "pan", row)


async def opened(
    engine: AsyncEngine,
    ctx: RequestContext,
    value: bytes,
    row: UUID = ROW,
    *,
    read_only: bool = False,
) -> str:
    async with transaction(engine, ctx, read_only=read_only) as scoped:
        return await unseal(scoped, value, "staff", "pan", row)


async def other_company(engine: AsyncEngine, ctx: RequestContext) -> RequestContext:
    return RequestContext(scope=ctx.scope, actor=ctx.actor, tenant_id=await provision(engine))


async def test_a_value_comes_back_and_its_keyset_is_stored_encrypted(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secret = await sealed(company_engine, ctx, "ABCDE1234F")
    assert b"ABCDE1234F" not in secret
    assert await opened(company_engine, ctx, secret) == "ABCDE1234F"
    async with transaction(company_engine, ctx) as scoped:
        stored = (await scoped.db.scalars(select(CompanyKeyset.keyset))).all()
    assert len(stored) == 1
    assert "encryptedKeyset" in stored[0]
    assert "keyData" not in stored[0]


async def test_a_ciphertext_moved_to_another_row_or_column_does_not_open(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secret = await sealed(company_engine, ctx, "ABCDE1234F")
    with pytest.raises(tink.TinkError):
        await opened(company_engine, ctx, secret, uuid7())
    async with transaction(company_engine, ctx) as scoped:
        with pytest.raises(tink.TinkError):
            await unseal(scoped, secret, "staff", "aadhaar", ROW)


async def test_another_company_cannot_open_it(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secret = await sealed(company_engine, ctx, "ABCDE1234F")
    with pytest.raises(tink.TinkError):
        await opened(company_engine, await other_company(company_engine, ctx), secret)


async def test_a_keyset_copied_to_another_company_does_not_open(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None, owner: Engine
) -> None:
    other = await other_company(company_engine, ctx)
    await sealed(company_engine, ctx, "x")
    await sealed(company_engine, other, "y")
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE company_keysets SET keyset ="
                " (SELECT keyset FROM company_keysets WHERE tenant_id = :mine AND purpose = 'aead')"
                " WHERE tenant_id = :theirs AND purpose = 'aead'"
            ),
            {"mine": ctx.tenant_id, "theirs": other.tenant_id},
        )
    forget()
    with pytest.raises(tink.TinkError):
        await sealed(company_engine, other, "z")


async def test_fingerprints_match_the_same_value_in_one_field_only(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    other = await other_company(company_engine, ctx)
    async with transaction(company_engine, ctx) as scoped:
        first = await fingerprint(scoped, "ABCDE1234F", "staff.pan")
        again = await fingerprint(scoped, " abcde1234f ", "staff.pan")
        elsewhere = await fingerprint(scoped, "ABCDE1234F", "staff.bank_account")
    async with transaction(company_engine, other) as scoped:
        theirs = await fingerprint(scoped, "ABCDE1234F", "staff.pan")
    assert (first == again, len(first)) == (True, 32)
    assert first not in {elsewhere, theirs}


async def test_concurrent_first_use_makes_one_keyset_per_company(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    rows = [uuid7() for _ in range(4)]
    secrets = await asyncio.gather(
        *(sealed(company_engine, ctx, f"value {n}", row) for n, row in enumerate(rows))
    )
    forget()
    for n, (row, secret) in enumerate(zip(rows, secrets, strict=True)):
        assert await opened(company_engine, ctx, secret, row) == f"value {n}"
    async with transaction(company_engine, ctx) as scoped:
        count = await scoped.db.scalar(select(func.count()).select_from(CompanyKeyset))
    assert count == 1


async def seal_then_fail(engine: AsyncEngine, ctx: RequestContext) -> None:
    async with transaction(engine, ctx) as scoped:
        await seal(scoped, "first", "staff", "pan", ROW)
        raise LookupError


async def test_a_key_made_in_a_rolled_back_transaction_is_kept(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    with pytest.raises(LookupError):
        await seal_then_fail(company_engine, ctx)
    secret = await sealed(company_engine, ctx, "ABCDE1234F")
    forget()
    assert await opened(company_engine, ctx, secret) == "ABCDE1234F"


async def test_a_cold_cache_opens_values_in_a_read_only_transaction(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    async with transaction(company_engine, ctx, read_only=True) as scoped:
        first = await fingerprint(scoped, "ABCDE1234F", "staff.pan")
    secret = await sealed(company_engine, ctx, "ABCDE1234F")
    forget()
    assert await opened(company_engine, ctx, secret, read_only=True) == "ABCDE1234F"
    async with transaction(company_engine, ctx, read_only=True) as scoped:
        assert await fingerprint(scoped, "ABCDE1234F", "staff.pan") == first


async def test_the_audit_log_never_sees_a_keyset(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None, owner: Engine
) -> None:
    await sealed(company_engine, ctx, "ABCDE1234F")
    with owner.connect() as db:
        row = db.execute(
            text(
                "SELECT new_values, redacted_changes FROM audit_log"
                " WHERE table_name = 'company_keysets' AND tenant_id = :tenant"
            ),
            {"tenant": ctx.tenant_id},
        ).one()
    assert "keyset" not in row.new_values
    assert row.redacted_changes == ["keyset"]


async def test_without_a_master_key_the_error_says_so(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("TITLECRM_MASTER_KEYSET")
    settings.cache_clear()
    crypto.master.cache_clear()
    with pytest.raises(RuntimeError, match="TITLECRM_MASTER_KEYSET"):
        await sealed(company_engine, ctx, "x", uuid7())


def test_production_will_not_start_without_a_master_key(
    app_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.delenv("TITLECRM_MASTER_KEYSET", raising=False)
    settings.cache_clear()
    crypto.master.cache_clear()
    with pytest.raises(RuntimeError, match="TITLECRM_MASTER_KEYSET"), TestClient(create_app()):
        pass
    settings.cache_clear()
