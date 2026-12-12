from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.architecture.test_search_functions import lender_draft
from tests.invoices.test_invoices import LAST_MONTH, deliver, draft, issue
from tests.orders.test_orders import ALL as ORDER_CAPS
from tests.orders.test_orders import create, seed
from tests.permissions.conftest import ADMIN, company, person
from tests.staff.conftest import act_as, served
from titlecrm.core.database import lock_assignment, transaction
from titlecrm.modules.leave.models import LeaveRequest, LeaveType
from titlecrm.modules.leave.rules import Status as LeaveStatus
from titlecrm.modules.leave.schemas import PolicyUpdate
from titlecrm.modules.orders.models import OrderStage
from titlecrm.modules.orders.rules import Stage
from titlecrm.modules.staff.models import StaffMember
from titlecrm.modules.staff.rules import EmploymentStatus, Origin

__all__ = ["served"]

IST = ZoneInfo("Asia/Kolkata")
EVERYTHING = frozenset({*ADMIN, *ORDER_CAPS, "payments.record", "orders.read_all"})
PAN = "QWERT9876Z"
ACCOUNT = "998877665544"
IFSC = "HDFC0001234"


@dataclass
class World:
    app: FastAPI
    http: TestClient
    tenant: UUID
    admin: UUID
    orders: dict[str, str]
    people: dict[str, UUID]
    accounts: dict[str, UUID]
    clients: dict[str, str]
    counties: dict[str, str]
    leads: dict[str, str]
    invoices: dict[str, dict[str, Any]]
    today: date
    owner: Engine
    engine: AsyncEngine

    def as_(self, *capabilities: str, who: UUID | None = None, granted: Any = None) -> TestClient:
        act_as(
            self.app,
            self.tenant,
            *(capabilities or EVERYTHING),
            who=who or self.admin,
            granted=granted,
        )
        return self.http

    def get(self, params: dict[str, Any] | None = None, **query: Any) -> Any:
        found = self.http.get("/api/search", params={**(params or {}), **query})
        assert found.status_code == 200, found.text
        return found.json()


def set_counter(owner: Engine, tenant: UUID, value: int) -> None:
    with owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO tenant_counters (id, tenant_id, kind, value)"
                " VALUES (:id, :t, 'order', :v)"
                " ON CONFLICT (tenant_id, kind) DO UPDATE SET value = :v"
            ),
            {"id": uuid7(), "t": tenant, "v": value},
        )


async def place(engine: AsyncEngine, tenant: UUID, order: str, holder: UUID) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        await lock_assignment(ctx)
        await ctx.db.execute(
            update(OrderStage)
            .where(OrderStage.order_id == UUID(order), OrderStage.stage == Stage.SEARCH)
            .values(
                assignee_id=holder,
                planned_on=func.current_date(),
                placed_at=func.now(),
                placement_source="manual",
            )
        )


def due(owner: Engine, order: str, at: datetime) -> None:
    with owner.begin() as db:
        db.execute(text("UPDATE orders SET due_at = :d WHERE id = :o"), {"d": at, "o": order})


def numbered(
    owner: Engine, tenant: UUID, number: int, http: TestClient, ids: Any, **extra: Any
) -> str:
    set_counter(owner, tenant, number - 1)
    made = create(http, ids, **extra)
    assert made["number"] == f"ORD-{number:05d}"
    return made["id"]


async def member(
    engine: AsyncEngine,
    tenant: UUID,
    name: str,
    *,
    linked: bool = True,
    left: bool = False,
) -> tuple[UUID, UUID | None]:
    account = await person(engine, tenant) if linked else None
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(
            StaffMember(
                id=made,
                tenant_id=tenant,
                account_id=account,
                full_name=name,
                origin=Origin.ADDED,
                joined_on=date(2024, 1, 1),
                employment_status=EmploymentStatus.LEFT if left else EmploymentStatus.ACTIVE,
                left_on=date(2025, 6, 30) if left else None,
            )
        )
    return made, account


async def add_orders(
    where: tuple[TestClient, UUID, AsyncEngine, Engine],
    acme: Any,
    hale: Any,
    counties: dict[str, str],
    uma_account: UUID,
) -> dict[str, str]:
    http, tenant, engine, owner = where
    today = datetime.now(IST).date()
    now = datetime.now(UTC)
    orders: dict[str, str] = {}
    orders["menon"] = numbered(owner, tenant, 4790, http, acme, buyers=["Ashok Menon"])
    await place(engine, tenant, orders["menon"], uma_account)
    orders["late"] = numbered(
        owner,
        tenant,
        4795,
        http,
        acme,
        buyers=["Farid Quist"],
        received_at=(now - timedelta(days=5)).isoformat(),
    )
    due(owner, orders["late"], now - timedelta(days=2))
    await place(engine, tenant, orders["late"], uma_account)
    orders["delgado"] = numbered(
        owner,
        tenant,
        4821,
        http,
        acme,
        buyers=["Rosa Delgado", "Martin Delgado"],
        property_street="9 Maple Rd",
    )
    orders["file"] = numbered(
        owner,
        tenant,
        4822,
        http,
        hale,
        buyers=["Tomas Bright"],
        client_file_number="HW-25-1187",
    )
    orders["parcel"] = numbered(
        owner,
        tenant,
        4823,
        http,
        acme,
        buyers=["Margaret O'Donnell"],
        parcel_number="12-034-567-000",
    )
    orders["seller"] = numbered(
        owner,
        tenant,
        4824,
        http,
        acme,
        sellers=["Ray Delgado"],
        county_id=counties["larkspur"],
        instructions="Rush. Closing is Friday",
        property_street="3 Alder Way",
    )
    orders["desai"] = numbered(owner, tenant, 4825, http, acme, buyers=["Anita R. Desai-Kapoor"])
    orders["estate"] = numbered(owner, tenant, 4826, http, acme, buyers=["Estate of Harold Finch"])
    orders["farms"] = numbered(owner, tenant, 4827, http, acme, buyers=["Whitlock Farms LLC"])
    orders["pruitt"] = numbered(owner, tenant, 4828, http, acme, buyers=["Dale Pruitt"])
    orders["rush"] = numbered(owner, tenant, 4829, http, acme, buyers=["Nell Trask"], tier="rush")
    orders["lender"] = numbered(owner, tenant, 4830, http, acme, buyers=["Gina Voss"])
    orders["tomorrow"] = numbered(owner, tenant, 4831, http, acme, buyers=["Omar Tide"])
    received = datetime.combine(today - timedelta(days=1), datetime.min.time(), IST).replace(
        hour=11
    )
    orders["yesterday"] = numbered(
        owner, tenant, 4833, http, acme, buyers=["Yara Mott"], received_at=received.isoformat()
    )
    tuesday = today - timedelta(days=(today.weekday() - 1 - 1) % 7 + 1)
    orders["tuesday"] = numbered(
        owner,
        tenant,
        4832,
        http,
        hale,
        buyers=["Lou Penn"],
        tier="rush",
        received_at=datetime.combine(tuesday, datetime.min.time(), IST)
        .replace(hour=10)
        .isoformat(),
    )

    end_of_day = datetime.combine(today + timedelta(days=1), datetime.min.time(), IST)
    due(owner, orders["rush"], now + (end_of_day - now) / 2)
    due(owner, orders["tomorrow"], end_of_day + timedelta(hours=12))

    await lender_draft(engine, tenant, orders["lender"])
    return orders


async def build(
    served: tuple[FastAPI, TestClient], tenant: UUID, engine: AsyncEngine, owner: Engine
) -> World:
    app, http = served
    admin = await person(engine, tenant)
    act_as(app, tenant, *EVERYTHING, who=admin)
    today = datetime.now(IST).date()
    clients: dict[str, str] = {}

    billed = seed(http, code="VAL", name="Vale Invoicing", payment_terms_days=0)
    deliver(http, billed)
    invoices = {
        "overdue": issue(http, draft(http, billed), issued_on=LAST_MONTH.isoformat()),
    }
    clients["billed"] = billed["client_id"]

    acme = seed(http, code="ACM", name="Acme Settlement")
    hale = seed(http, code="HWL", name="Hale & Whitlock LLP")
    clients |= {"acme": acme["client_id"], "hale": hale["client_id"]}

    larkspur = http.post("/api/counties/add", json={"state": "NY", "name": "Larkspur County"})
    assert larkspur.status_code == 201, larkspur.text
    counties = {"larkspur": larkspur.json()["id"]}

    uma, uma_account = await member(engine, tenant, "Uma Reddy")
    sankar, _ = await member(engine, tenant, "Uma Sankar")
    zz, _ = await member(engine, tenant, "Zzaid Khan", linked=False)
    gone, _ = await member(engine, tenant, "Lena Leaver", linked=False, left=True)
    assert uma_account is not None
    people = {"uma": uma, "sankar": sankar, "zz": zz, "leaver": gone}
    accounts = {"uma": uma_account}

    orders = await add_orders((http, tenant, engine, owner), acme, hale, counties, uma_account)

    accounts["rep"] = await person(engine, tenant)
    leads = add_leads(http, accounts["rep"])
    pay_and_leave(http, uma)
    await leave(engine, tenant, uma, admin)
    open_every_day(http)
    return World(
        app,
        http,
        tenant,
        admin,
        orders,
        people,
        accounts,
        clients,
        counties,
        leads,
        invoices,
        today,
        owner,
        engine,
    )


def add_leads(http: TestClient, rep: UUID) -> dict[str, str]:
    leads: dict[str, str] = {}
    for name, contact in (
        ("Vanderbilt American Title", "Pia Vance"),
        ("Cobalt Escrow", "Sam Rowe"),
        ("Won Title Group", "Ida Won"),
    ):
        made = http.post(
            "/api/leads/add",
            json={
                "company_name": name,
                "first_note": "Met at the conference",
                "owner_id": str(rep) if name == "Cobalt Escrow" else None,
                "contacts": [{"full_name": contact, "email": f"{contact[:3]}@x.example"}],
            },
        )
        assert made.status_code == 201, made.text
        leads[name] = made.json()["id"]
    won = http.post(f"/api/leads/{leads['Won Title Group']}/win", json={"client_code": "WON"})
    assert won.status_code == 200, won.text
    return leads


def pay_and_leave(http: TestClient, uma: UUID) -> None:
    sealed = http.post(
        f"/api/staff/{uma}/pay/set",
        json={
            "pan": PAN,
            "bank_account": ACCOUNT,
            "bank_ifsc": IFSC,
            "annual_ctc": "960000.00",
        },
    )
    assert sealed.status_code == 200, sealed.text


async def leave(engine: AsyncEngine, tenant: UUID, uma: UUID, admin: UUID) -> None:
    now = datetime.now(UTC)
    today = datetime.now(IST).date()
    async with transaction(engine, company(tenant)) as ctx:
        kind = LeaveType(code="paid", name="Paid leave")
        kind.tenant_id = tenant
        ctx.db.add(kind)
        await ctx.db.flush()
        ctx.db.add(
            LeaveRequest(
                tenant_id=tenant,
                staff_member_id=uma,
                leave_type_id=kind.id,
                starts_on=today - timedelta(days=1),
                ends_on=today + timedelta(days=1),
                days=Decimal(3),
                unpaid_days=Decimal(0),
                reason="Family wedding",
                status=LeaveStatus.APPROVED,
                decided_at=now,
                decided_by_id=admin,
            )
        )


def open_every_day(http: TestClient) -> None:
    policy = http.get("/api/leave/policy").json()
    changed = http.post(
        "/api/leave/policy/change",
        json={
            **{k: policy[k] for k in PolicyUpdate.model_fields if k in policy},
            "exclude_weekly_offs": False,
            "exclude_holidays": False,
            "weekly_off_mask": 0,
        },
    )
    assert changed.status_code == 200, changed.text


@pytest.fixture
async def world(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> World:
    return await build(served, tenant, company_engine, owner)
