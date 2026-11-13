import asyncio
import os
import re
from pathlib import Path
from typing import Protocol
from uuid import UUID, uuid4

from titlecrm.core.config import settings
from titlecrm.core.database import outside_transaction

MAX_BYTES = 25 << 20
KEY = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}(/[A-Za-z0-9][A-Za-z0-9._-]{0,127}){1,7}")


class Missing(LookupError):
    pass


class Storage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> bytes: ...

    def delete(self, key: str) -> None: ...


def key_for(tenant_id: UUID, *parts: str) -> str:
    return checked("/".join([str(tenant_id), *parts]))


def checked(key: str) -> str:
    if not KEY.fullmatch(key):
        raise ValueError("a storage key is a company id followed by plain path segments")
    try:
        UUID(key.split("/", maxsplit=1)[0])
    except ValueError:
        raise ValueError("a storage key starts with its company id") from None
    return key


class LocalDisk:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def path(self, key: str) -> Path:
        found = (self.root / checked(key)).resolve()
        if not found.is_relative_to(self.root):
            raise ValueError("a storage key stays inside the storage directory")
        return found

    def put(self, key: str, data: bytes, content_type: str) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(f".{target.name}.{uuid4().hex}")
        try:
            partial.write_bytes(data)
            os.replace(partial, target)
        finally:
            partial.unlink(missing_ok=True)

    def get(self, key: str) -> bytes:
        try:
            return self.path(key).read_bytes()
        except FileNotFoundError:
            raise Missing(key) from None

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)


def driver() -> Storage:
    found = settings()
    if found.environment in {"staging", "production"} and not found.storage_allow_local:
        raise RuntimeError(
            "TITLECRM_STORAGE_ALLOW_LOCAL must be set to keep files on local disk outside"
            " development"
        )
    return LocalDisk(found.storage_dir)


async def put(key: str, data: bytes, content_type: str) -> None:
    outside_transaction("storage")
    if len(data) > MAX_BYTES:
        raise ValueError(f"a stored file may be at most {MAX_BYTES} bytes")
    await asyncio.to_thread(driver().put, checked(key), data, content_type)


async def get(key: str) -> bytes:
    outside_transaction("storage")
    return await asyncio.to_thread(driver().get, checked(key))


async def delete(key: str) -> None:
    outside_transaction("storage")
    await asyncio.to_thread(driver().delete, checked(key))
