from pathlib import Path
from uuid import uuid7

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.infrastructure import storage


def settle(monkeypatch: pytest.MonkeyPatch, environment: str, root: Path, **values: str) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", environment)
    monkeypatch.setenv("TITLECRM_DATABASE_URL", "postgresql://app@localhost/titlecrm")
    monkeypatch.setenv("TITLECRM_STORAGE_DIR", str(root))
    monkeypatch.delenv("TITLECRM_STORAGE_ALLOW_LOCAL", raising=False)
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    settings.cache_clear()


def written(root: Path) -> list[Path]:
    return list(root.iterdir())


@pytest.fixture(autouse=True)
def fresh_settings() -> None:
    settings.cache_clear()


async def test_a_file_is_kept_read_back_and_deleted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settle(monkeypatch, "test", tmp_path)
    tenant = uuid7()
    key = storage.key_for(tenant, "intake", "message", "raw.eml")
    await storage.put(key, b"first", "message/rfc822")
    await storage.put(key, b"second", "message/rfc822")
    assert await storage.get(key) == b"second"
    assert (tmp_path / str(tenant) / "intake" / "message" / "raw.eml").read_bytes() == b"second"
    assert [path.name for path in (tmp_path / str(tenant) / "intake" / "message").iterdir()] == [
        "raw.eml"
    ]
    await storage.delete(key)
    await storage.delete(key)
    with pytest.raises(storage.Missing):
        await storage.get(key)
    settings.cache_clear()


@pytest.mark.parametrize(
    "key",
    [
        "../outside",
        "{tenant}/../other/file",
        "{tenant}/a/../../file",
        "/etc/passwd",
        "{tenant}//file",
        "{tenant}/.hidden",
        "{tenant}/a\\b",
        "{tenant}/a\x00b",
        "{tenant}",
        "not-a-company/file",
        "{tenant}/file/",
        "{tenant}/sp ace",
    ],
)
async def test_a_key_cannot_leave_its_company_or_the_storage_directory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, key: str
) -> None:
    settle(monkeypatch, "test", tmp_path / "root")
    named = key.replace("{tenant}", str(uuid7()))
    for call in (storage.put(named, b"x", "text/plain"), storage.get(named), storage.delete(named)):
        with pytest.raises(ValueError, match="storage key"):
            await call
    assert written(tmp_path) == []
    settings.cache_clear()


def test_a_key_is_namespaced_by_its_company() -> None:
    tenant = uuid7()
    assert storage.key_for(tenant, "intake", "a.pdf") == f"{tenant}/intake/a.pdf"
    with pytest.raises(ValueError, match="storage key"):
        storage.key_for(tenant, "..", "a.pdf")


async def test_a_link_out_of_the_directory_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, outside = tmp_path / "root", tmp_path / "outside"
    tenant = uuid7()
    (root / str(tenant)).mkdir(parents=True)
    outside.mkdir()
    (outside / "secret").write_bytes(b"secret")
    (root / str(tenant) / "link").symlink_to(outside)
    settle(monkeypatch, "test", root)
    with pytest.raises(ValueError, match="inside the storage directory"):
        await storage.get(f"{tenant}/link/secret")
    settings.cache_clear()


async def test_a_file_over_the_limit_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settle(monkeypatch, "test", tmp_path)
    monkeypatch.setattr(storage, "MAX_BYTES", 8)
    key = storage.key_for(uuid7(), "big")
    with pytest.raises(ValueError, match="at most 8 bytes"):
        await storage.put(key, b"123456789", "text/plain")
    await storage.put(key, b"12345678", "text/plain")
    settings.cache_clear()


async def test_storage_refuses_to_run_inside_a_transaction(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    company_engine: AsyncEngine,
    ctx: RequestContext,
) -> None:
    settle(monkeypatch, "test", tmp_path)
    key = storage.key_for(uuid7(), "file")
    async with transaction(company_engine, ctx):
        for call in (storage.put(key, b"x", "text/plain"), storage.get(key), storage.delete(key)):
            with pytest.raises(RuntimeError, match="storage was called with a database"):
                await call
    settings.cache_clear()


@pytest.mark.parametrize("environment", ["staging", "production"])
async def test_local_disk_is_refused_outside_development_unless_allowed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, environment: str
) -> None:
    settle(monkeypatch, environment, tmp_path)
    key = storage.key_for(uuid7(), "file")
    with pytest.raises(RuntimeError, match="TITLECRM_STORAGE_ALLOW_LOCAL"):
        await storage.put(key, b"x", "text/plain")
    settle(monkeypatch, environment, tmp_path, TITLECRM_STORAGE_ALLOW_LOCAL="true")
    await storage.put(key, b"x", "text/plain")
    assert await storage.get(key) == b"x"
    settings.cache_clear()
