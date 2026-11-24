import json
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from typing import Any, NamedTuple
from uuid import UUID, uuid7

import psycopg
import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, hire
from tests.permissions.conftest import signed_in_as
from titlecrm.core.context import Impersonation, RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.modules.chat import jobs, service
from titlecrm.modules.chat.schemas import DirectOpen, GroupCreate, MessageCreate
from titlecrm.modules.permissions.models import BuiltinRole


@dataclass(frozen=True)
class Person:
    account: UUID
    member: UUID
    name: str


@dataclass(frozen=True)
class Crew:
    engine: AsyncEngine
    owner: Engine
    tenant: UUID
    admin: Person
    asha: Person
    ravi: Person
    meena: Person
    lead: Person

    async def ctx(self, who: Person) -> RequestContext:
        return await signed_in_as(self.engine, self.tenant, who.account)

    async def support(self, who: Person) -> RequestContext:
        found = await self.ctx(who)
        return replace(found, impersonation=Impersonation(uuid7(), self.tenant, "Support", "Help"))

    def system(self, name: str = "tests.chat") -> RequestContext:
        return RequestContext(scope=Scope.TENANT, actor=SystemActor(name), tenant_id=self.tenant)

    async def run[T](
        self, who: Person | RequestContext, act: Callable[..., Awaitable[T]], *args: Any
    ) -> T:
        found = who if isinstance(who, RequestContext) else await self.ctx(who)
        async with transaction(self.engine, found) as ctx:
            return await act(ctx, *args)

    async def job(self, act: Callable[..., Awaitable[None]], **facts: Any) -> None:
        await act(Work(self.system(), self.engine), **facts)

    async def hire(self, name: str, departments: tuple[UUID, ...] = ()) -> Person:
        return await named(
            Place(self.engine, self.owner, self.tenant), name, departments=departments
        )

    async def rooms(self) -> None:
        await self.job(jobs.sync_rooms)

    async def direct(self, a: Person, b: Person) -> UUID:
        return (await self.run(a, service.open_direct, DirectOpen(account_id=b.account))).id

    async def group(self, by: Person, *members: Person, title: str = "Closers") -> UUID:
        made = GroupCreate(title=title, member_ids=[m.account for m in members])
        return (await self.run(by, service.add_group, made)).id

    async def send(
        self,
        who: Person | RequestContext,
        conversation: UUID,
        body: str,
        client: UUID | None = None,
    ) -> Any:
        sent = MessageCreate(body=body, client_id=client or uuid7())
        return await self.run(who, service.add_message, conversation, sent)

    def rows(self, query: str, **params: Any) -> list[Any]:
        with self.owner.connect() as db:
            return list(db.execute(text(query), params).all())

    def write(self, query: str, **params: Any) -> None:
        with self.owner.begin() as db:
            db.execute(text(query), {"t": self.tenant, **params})

    def hide_orders(self) -> None:
        self.write(
            "DELETE FROM role_grants WHERE tenant_id = :t AND permission = 'orders.read_all'"
            " AND role_id IN (SELECT id FROM roles WHERE tenant_id = :t AND key = 'staff')"
        )

    def order(self, number: str, holder: Person | None = None) -> UUID:
        made, client, product = uuid7(), uuid7(), uuid7()
        code = number.replace("-", "")[-6:]
        self.write(
            "INSERT INTO clients (id, tenant_id, code, name) VALUES (:c, :t, :code, 'Acme Title')",
            c=client,
            code=f"C{code}",
        )
        self.write(
            "INSERT INTO products (id, tenant_id, code, name) VALUES (:p, :t, :code, 'Search')",
            p=product,
            code=f"P{code}",
        )
        self.write(
            "INSERT INTO orders (id, tenant_id, number, client_id, product_id, tier,"
            " status_code, property_street, property_city, property_state, received_at,"
            " promise_hours, turnaround_hours, due_at, fee, fee_breakdown)"
            " VALUES (:o, :t, :number, :c, :p, 'standard', 'search', '1 Main', 'Austin', 'TX',"
            " now(), 24, 24, now() + interval '1 day', 30, '{}')",
            o=made,
            number=number,
            c=client,
            p=product,
        )
        if holder is not None:
            self.hold(made, holder)
        return made

    def hold(self, order: UUID, holder: Person, stage: str = "search") -> None:
        self.write(
            "INSERT INTO order_stages (id, tenant_id, order_id, stage, status, assignee_id,"
            " planned_on, placed_at, placement_source)"
            " VALUES (:i, :t, :o, :stage, 'assigned', :a, current_date, now(), 'manual')"
            " ON CONFLICT (tenant_id, order_id, stage) DO UPDATE SET assignee_id = :a",
            i=uuid7(),
            o=order,
            stage=stage,
            a=holder.account,
        )


class Ear:
    def __init__(self, db: psycopg.AsyncConnection) -> None:
        self.db = db

    async def heard(self, wait: float = 0.5) -> list[dict[str, str]]:
        found: list[dict[str, str]] = []
        async for note in self.db.notifies(timeout=wait):
            found.append({"channel": note.channel, **json.loads(note.payload)})
        return found


@asynccontextmanager
async def listening(url: str) -> AsyncIterator[Ear]:
    async with await psycopg.AsyncConnection.connect(url, autocommit=True) as db:
        await db.execute("LISTEN chat")
        await db.execute("LISTEN chat_access")
        yield Ear(db)


class Place(NamedTuple):
    engine: AsyncEngine
    owner: Engine
    tenant: UUID


async def named(
    place: Place,
    name: str,
    role: BuiltinRole = BuiltinRole.STAFF,
    departments: tuple[UUID, ...] = (),
) -> Person:
    found: Someone = await hire(place.engine, place.tenant, role, departments)
    with place.owner.begin() as db:
        db.execute(
            text("UPDATE staff_members SET full_name = :name WHERE id = :id"),
            {"name": name, "id": found.member},
        )
    return Person(found.account, found.member, name)


@pytest.fixture
async def crew(company_engine: AsyncEngine, owner: Engine, tenant: UUID) -> Crew:
    place = Place(company_engine, owner, tenant)
    made = Crew(
        company_engine,
        owner,
        tenant,
        await named(place, "Anil Admin", BuiltinRole.ADMIN),
        await named(place, "Asha Rao"),
        await named(place, "Ravi Kumar"),
        await named(place, "Meena Iyer"),
        await named(place, "Lata Lead", BuiltinRole.LEAD),
    )
    await made.rooms()
    return made


def code(error: BaseException) -> str:
    return str(getattr(error, "code", ""))
