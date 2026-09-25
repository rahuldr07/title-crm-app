import asyncio
from collections.abc import Iterator
from uuid import uuid7

import pytest
import tink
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
    crypto._handles.clear()


async def sealed(engine: AsyncEngine, ctx: RequestContext, value: str, where: str) -> bytes:
    async with transaction(engine, ctx) as scoped:
        return await seal(scoped, value, where)


async def opened(engine: AsyncEngine, ctx: RequestContext, value: bytes, where: str) -> str:
    async with transaction(engine, ctx) as scoped:
        return await unseal(scoped, value, where)


async def test_a_value_comes_back_and_its_keyset_is_stored_encrypted(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secret = await sealed(company_engine, ctx, "ABCDE1234F", "staff.pan:1")
    assert b"ABCDE1234F" not in secret
    assert await opened(company_engine, ctx, secret, "staff.pan:1") == "ABCDE1234F"
    async with transaction(company_engine, ctx) as scoped:
        stored = (await scoped.db.scalars(select(CompanyKeyset.keyset))).all()
    assert len(stored) == 1
    assert "encryptedKeyset" in stored[0]
    assert "keyData" not in stored[0]


async def test_a_ciphertext_moved_to_another_field_or_row_does_not_open(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secret = await sealed(company_engine, ctx, "ABCDE1234F", "staff.pan:1")
    for elsewhere in ("staff.pan:2", "staff.aadhaar:1"):
        with pytest.raises(tink.TinkError):
            await opened(company_engine, ctx, secret, elsewhere)


async def test_another_company_cannot_open_it(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secret = await sealed(company_engine, ctx, "ABCDE1234F", "staff.pan:1")
    other = RequestContext(
        scope=ctx.scope, actor=ctx.actor, tenant_id=await provision(company_engine)
    )
    with pytest.raises(tink.TinkError):
        await opened(company_engine, other, secret, "staff.pan:1")


async def test_fingerprints_match_the_same_value_and_differ_between_companies(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    other = RequestContext(
        scope=ctx.scope, actor=ctx.actor, tenant_id=await provision(company_engine)
    )
    async with transaction(company_engine, ctx) as scoped:
        first = await fingerprint(scoped, "ABCDE1234F")
        again = await fingerprint(scoped, " abcde1234f ")
    async with transaction(company_engine, other) as scoped:
        theirs = await fingerprint(scoped, "ABCDE1234F")
    assert first == again
    assert first != theirs


async def test_concurrent_first_use_makes_one_keyset_per_company(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None
) -> None:
    secrets = await asyncio.gather(
        *(sealed(company_engine, ctx, f"value {n}", f"staff.pan:{n}") for n in range(4))
    )
    crypto._handles.clear()
    assert [
        await opened(company_engine, ctx, s, f"staff.pan:{n}") for n, s in enumerate(secrets)
    ] == [f"value {n}" for n in range(4)]
    async with transaction(company_engine, ctx) as scoped:
        count = await scoped.db.scalar(select(func.count()).select_from(CompanyKeyset))
    assert count == 1


async def test_the_audit_log_never_sees_a_keyset(
    company_engine: AsyncEngine, ctx: RequestContext, keys: None, owner: Engine
) -> None:
    await sealed(company_engine, ctx, "ABCDE1234F", "staff.pan:1")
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
        await sealed(company_engine, ctx, "x", f"staff.pan:{uuid7()}")
