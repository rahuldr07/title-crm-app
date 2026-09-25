import unicodedata
from functools import cache
from uuid import UUID, uuid7

import tink
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from tink import aead, mac, secret_key_access
from tink import json_proto_keyset_format as keysets

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.models import CompanyKeyset, KeyPurpose

aead.register()
mac.register()

TEMPLATES = {
    KeyPurpose.AEAD: aead.aead_key_templates.AES256_GCM,
    KeyPurpose.MAC: mac.mac_key_templates.HMAC_SHA256_256BITTAG,
}
_handles: dict[tuple[UUID, KeyPurpose], tink.KeysetHandle] = {}


@cache
def master() -> aead.Aead:
    keyset = settings().master_keyset
    if keyset is None:
        raise RuntimeError("TITLECRM_MASTER_KEYSET is not set, so company keys cannot be opened")
    handle = keysets.parse(keyset.get_secret_value(), secret_key_access.TOKEN)
    return handle.primitive(aead.Aead)


async def _handle(ctx: RequestContext, purpose: KeyPurpose) -> tink.KeysetHandle:
    if ctx.tenant_id is None:
        raise RuntimeError("company keys exist only inside a company")
    cached = _handles.get((ctx.tenant_id, purpose))
    if cached is not None:
        return cached
    bound = f"{ctx.tenant_id}:{purpose.value}".encode()
    fresh = keysets.serialize_encrypted(tink.new_keyset_handle(TEMPLATES[purpose]), master(), bound)
    await ctx.db.execute(
        insert(CompanyKeyset)
        .values(id=uuid7(), tenant_id=ctx.tenant_id, purpose=purpose, keyset=fresh)
        .on_conflict_do_nothing(index_elements=["tenant_id", "purpose"])
    )
    stored = await ctx.db.scalar(
        select(CompanyKeyset.keyset).where(CompanyKeyset.purpose == purpose)
    )
    if stored is None:
        raise RuntimeError(f"the company's {purpose.value} keyset could not be stored")
    handle = keysets.parse_encrypted(stored, master(), bound)
    _handles[(ctx.tenant_id, purpose)] = handle
    return handle


async def seal(ctx: RequestContext, value: str, where: str) -> bytes:
    handle = await _handle(ctx, KeyPurpose.AEAD)
    return handle.primitive(aead.Aead).encrypt(value.encode(), where.encode())


async def unseal(ctx: RequestContext, sealed: bytes, where: str) -> str:
    handle = await _handle(ctx, KeyPurpose.AEAD)
    return handle.primitive(aead.Aead).decrypt(sealed, where.encode()).decode()


async def fingerprint(ctx: RequestContext, value: str) -> bytes:
    normal = unicodedata.normalize("NFKC", value).strip().casefold()
    handle = await _handle(ctx, KeyPurpose.MAC)
    return handle.primitive(mac.Mac).compute_mac(normal.encode())
