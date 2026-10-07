from uuid import UUID

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.orders.test_orders import PEOPLE
from tests.permissions.conftest import person


@pytest.fixture
async def other_tenant(company_engine: AsyncEngine) -> UUID:
    made = await provision(company_engine)
    PEOPLE[made] = await person(company_engine, made)
    return made
