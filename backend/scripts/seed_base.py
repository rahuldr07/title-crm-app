from collections import Counter
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Concatenate
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncEngine

from scripts.seed_data import (
    ADMIN_KEY,
    CLIENTS,
    COUNTIES,
    DESIGN_NOW,
    HOLIDAYS,
    LEADS,
    ORDERS,
    STAFF,
    ClientSpec,
    CountySpec,
    LeadSpec,
    OrderSpec,
    Person,
)
from titlecrm.core.catalogue import OWNER_GRANTS
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction

SCALES = ("small", "design")
SMALL_CLIENTS = ("MGR", "CSS")
SMALL_LEADS = 3
SMALL_MONTHS = 2
DESIGN_MONTHS = 6
SMALL_ORDERS_PER_INVOICE = 2
EVERY_ORDER = 10**6
SMALL_ATTENDANCE_DAYS = 2
DESIGN_ATTENDANCE_DAYS = 5
SMALL_ATTENDANCE_PEOPLE = 4
LEAD_KEY = "sk"
STAFF_ZONE = "Asia/Kolkata"
CLIENT_ZONE = "America/New_York"


def build[M: BaseModel](model: type[M], **fields: object) -> M:
    return model.model_validate(fields)


def iso(day: date) -> str:
    return day.isoformat()


@dataclass(frozen=True, slots=True)
class Options:
    slug: str
    name: str
    scale: str
    admin_email: str
    admin_name: str
    domain: str
    password: str
    orders_per_invoice: int | None
    anchor: datetime
    environment: str
    allow: bool = False

    @property
    def months(self) -> int:
        return SMALL_MONTHS if self.scale == "small" else DESIGN_MONTHS

    @property
    def per_invoice(self) -> int:
        if self.orders_per_invoice is not None:
            return self.orders_per_invoice
        return SMALL_ORDERS_PER_INVOICE if self.scale == "small" else EVERY_ORDER

    @property
    def attendance_days(self) -> int:
        return SMALL_ATTENDANCE_DAYS if self.scale == "small" else DESIGN_ATTENDANCE_DAYS

    @property
    def with_passwords(self) -> bool:
        return self.environment in {"development", "test"}


def scaled_clients(scale: str) -> tuple[ClientSpec, ...]:
    if scale == "small":
        return tuple(c for c in CLIENTS if c.code in SMALL_CLIENTS)
    return CLIENTS


def scaled_orders(scale: str) -> tuple[OrderSpec, ...]:
    wanted = {c.code for c in scaled_clients(scale)}
    return tuple(o for o in ORDERS if o.client in wanted)


def scaled_staff(scale: str) -> tuple[Person, ...]:
    if scale != "small":
        return STAFF
    keep = {ADMIN_KEY, LEAD_KEY}
    for order in scaled_orders(scale):
        keep.update(
            key
            for key in (
                order.search,
                order.search_qc,
                order.typing,
                order.typing_qc,
                order.doc_req,
                order.rts,
            )
            if key
        )
    return tuple(p for p in STAFF if p.key in keep)


def scaled_leads(scale: str) -> tuple[LeadSpec, ...]:
    return LEADS[:SMALL_LEADS] if scale == "small" else LEADS


def scaled_counties(scale: str) -> tuple[CountySpec, ...]:
    if scale != "small":
        return COUNTIES
    used = {(o.state, o.county) for o in scaled_orders(scale)}
    return tuple(c for c in COUNTIES if (c.state, c.name) in used)


def last_month(anchor: datetime) -> date:
    return (anchor - timedelta(days=4)).astimezone(UTC).date().replace(day=1)


def month_start(base: date, back: int) -> date:
    index = base.year * 12 + base.month - 1 - back
    return date(index // 12, index % 12 + 1, 1)


def holidays_in(year: int) -> list[tuple[date, str]]:
    return [(h.day, h.name) for h in HOLIDAYS if h.day.year == year]


@dataclass(slots=True)
class Seeder:
    engine: AsyncEngine
    tenant: UUID
    options: Options
    capabilities: frozenset[str]
    admin: UUID
    counts: Counter[str] = field(default_factory=Counter)
    accounts: dict[str, UUID] = field(default_factory=dict)
    members: dict[str, UUID] = field(default_factory=dict)
    departments: dict[str, UUID] = field(default_factory=dict)
    roles: dict[str, UUID] = field(default_factory=dict)
    clients: dict[str, UUID] = field(default_factory=dict)
    products: dict[str, UUID] = field(default_factory=dict)
    counties: dict[tuple[str, str], UUID] = field(default_factory=dict)

    @property
    def anchor(self) -> datetime:
        return self.options.anchor

    def shifted(self, moment: datetime) -> datetime:
        return moment + (self.anchor - DESIGN_NOW)

    def context(self, actor: UUID, now: datetime) -> RequestContext:
        return RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(actor),
            tenant_id=self.tenant,
            capabilities=self.capabilities,
            granted=OWNER_GRANTS,
            now=now,
            stepped_up_at=now,
            passkey_session=True,
            second_factor_required=False,
        )

    @asynccontextmanager
    async def open(
        self, actor: UUID | None = None, now: datetime | None = None
    ) -> AsyncIterator[RequestContext]:
        async with transaction(
            self.engine, self.context(actor or self.admin, now or self.anchor)
        ) as scoped:
            yield scoped

    async def call[**P, T](
        self,
        actor: UUID | None,
        now: datetime | None,
        service: Callable[Concatenate[RequestContext, P], Awaitable[T]],
        *args: P.args,
        **kwargs: P.kwargs,
    ) -> T:
        async with self.open(actor, now) as scoped:
            return await service(scoped, *args, **kwargs)

    def people_in(self, department: str) -> list[str]:
        return [p.key for p in scaled_staff(self.options.scale) if department in p.departments]
