from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime
from uuid import UUID

import pytest
import tink
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.attendance.conftest import Someone, acting, hire
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.modules.permissions.models import BuiltinRole

NOW = datetime(2026, 10, 14, 6, 0, tzinfo=UTC)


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


class Team:
    def __init__(
        self, tenant: UUID, admin: Someone, first: Someone, second: Someone, other_admin: Someone
    ) -> None:
        self.tenant = tenant
        self.admin = admin
        self.first = first
        self.second = second
        self.other_admin = other_admin

    def ctx(self, who: Someone, *, step_up: bool = False) -> RequestContext:
        found = acting(self.tenant, who, NOW)
        return replace(found, stepped_up_at=NOW if step_up else None)


@pytest.fixture
async def team(company_engine: AsyncEngine, tenant: UUID) -> Team:
    admin = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    first = await hire(company_engine, tenant)
    second = await hire(company_engine, tenant)
    other_admin = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    return Team(tenant, admin, first, second, other_admin)
