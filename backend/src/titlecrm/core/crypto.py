import copy
import unicodedata
from dataclasses import replace
from functools import cache
from time import monotonic
from typing import Any
from uuid import UUID, uuid7

import tink
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, mac, secret_key_access
from tink import json_proto_keyset_format as keysets

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.models import CompanyKeyset, KeyPurpose

aead.register()
mac.register()

CACHE_SECONDS = 300.0


def _raw(template: Any) -> Any:
    raw = copy.deepcopy(template)
    prefixes = raw.DESCRIPTOR.fields_by_name["output_prefix_type"].enum_type
    raw.output_prefix_type = prefixes.values_by_name["RAW"].number
    return raw


TEMPLATES = {
    KeyPurpose.AEAD: aead.aead_key_templates.AES256_GCM,
    KeyPurpose.MAC: _raw(mac.mac_key_templates.HMAC_SHA256_256BITTAG),
}
_handles: dict[tuple[UUID, KeyPurpose], tuple[float, tink.KeysetHandle]] = {}


@cache
def master() -> aead.Aead:
    keyset = settings().master_keyset
    if keyset is None:
        raise RuntimeError("TITLECRM_MASTER_KEYSET is not set, so company keys cannot be opened")
    handle = keysets.parse(keyset.get_secret_value(), secret_key_access.TOKEN)
    return handle.primitive(aead.Aead)


def forget(tenant_id: UUID) -> None:
    for purpose in KeyPurpose:
        _handles.pop((tenant_id, purpose), None)


def _bound(tenant_id: UUID, purpose: KeyPurpose) -> bytes:
    return f"titlecrm/company-keyset/v1:{tenant_id}:{purpose.value}".encode()


async def _stored(ctx: RequestContext, purpose: KeyPurpose) -> str | None:
    return await ctx.db.scalar(select(CompanyKeyset.keyset).where(CompanyKeyset.purpose == purpose))


async def _create(ctx: RequestContext, tenant_id: UUID, purpose: KeyPurpose) -> None:
    engine = ctx.db.bind
    if not isinstance(engine, AsyncEngine):
        raise RuntimeError("company keys are created through an engine")
    fresh = keysets.serialize_encrypted(
        tink.new_keyset_handle(TEMPLATES[purpose]), master(), _bound(tenant_id, purpose)
    )
    async with transaction(engine, replace(ctx, session=None)) as own:
        await own.db.execute(
            insert(CompanyKeyset)
            .values(id=uuid7(), tenant_id=tenant_id, purpose=purpose, keyset=fresh)
            .on_conflict_do_nothing(index_elements=["tenant_id", "purpose"])
        )


async def _handle(ctx: RequestContext, purpose: KeyPurpose) -> tink.KeysetHandle:
    tenant_id = ctx.tenant_id
    if tenant_id is None:
        raise RuntimeError("company keys exist only inside a company")
    cached = _handles.get((tenant_id, purpose))
    if cached is not None and monotonic() - cached[0] < CACHE_SECONDS:
        return cached[1]
    stored = await _stored(ctx, purpose)
    if stored is None:
        await _create(ctx, tenant_id, purpose)
        stored = await _stored(ctx, purpose)
    if stored is None:
        raise RuntimeError(f"the company's {purpose.value} keyset could not be stored")
    handle = keysets.parse_encrypted(stored, master(), _bound(tenant_id, purpose))
    _handles[(tenant_id, purpose)] = (monotonic(), handle)
    return handle


def _where(table: str, column: str, row: UUID) -> bytes:
    return f"{table}.{column}:{row}".encode()


async def seal(ctx: RequestContext, value: str, table: str, column: str, row: UUID) -> bytes:
    handle = await _handle(ctx, KeyPurpose.AEAD)
    return handle.primitive(aead.Aead).encrypt(value.encode(), _where(table, column, row))


async def unseal(ctx: RequestContext, sealed: bytes, table: str, column: str, row: UUID) -> str:
    handle = await _handle(ctx, KeyPurpose.AEAD)
    return handle.primitive(aead.Aead).decrypt(sealed, _where(table, column, row)).decode()


async def fingerprint(ctx: RequestContext, value: str, field: str) -> bytes:
    normal = unicodedata.normalize("NFKC", value).strip().casefold()
    handle = await _handle(ctx, KeyPurpose.MAC)
    return handle.primitive(mac.Mac).compute_mac(f"{field}\x00{normal}".encode())
