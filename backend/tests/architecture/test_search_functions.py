import re
from typing import Any
from uuid import UUID, uuid7

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, literal_column, select, table, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.sql import Select
from sqlalchemy.sql.elements import ColumnElement

from tests.conftest import provision
from tests.orders.test_orders import PEOPLE, admin, create, seed, served, staff
from tests.permissions.conftest import person
from titlecrm.core.context import RequestContext, Scope, SystemActor, platform_context
from titlecrm.core.database import transaction
from titlecrm.core.orm import spaced, stripped, word_start
from titlecrm.modules.intake.models import (
    DraftStatus,
    IntakeAddress,
    IntakeDraft,
    IntakeMessage,
    MessageStatus,
)

__all__ = ["served", "staff"]

ARMS = {
    "search_order_ids": [
        (spaced, "o.property_street"),
        (spaced, "o.property_city"),
        (spaced, "o.property_zip"),
        (spaced, "o.instructions"),
        (spaced, "x.full_name"),
    ],
    "search_order_idents": [
        (stripped, "o.number"),
        (stripped, "o.parcel_number"),
        (stripped, "o.client_file_number"),
    ],
    "search_draft_lender_ids": [(spaced, "d.lender")],
}
ARM_COUNTS = {"search_order_ids": 8, "search_order_idents": 3, "search_draft_lender_ids": 2}
CALLS = (
    ("SELECT search_order_ids(:w, false)", "rosa"),
    ("SELECT search_order_ids(:w, false)", "elm"),
    ("SELECT search_order_ids(:w, true)", "rossa"),
    ("SELECT search_order_idents(:w)", "ord"),
    ("SELECT search_draft_lender_ids(:w, false)", "bluewater"),
)


def compiled(expr: ColumnElement[str] | Select[Any]) -> str:
    return str(expr.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))


def test_the_search_functions_match_with_the_expressions_core_orm_builds(owner: Engine) -> None:
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT proname, prosrc FROM pg_proc WHERE proname = ANY(:names)"),
            {"names": list(ARMS)},
        )
        bodies: dict[str, str] = dict(rows.tuples().all())
    assert set(bodies) == set(ARMS)
    for name, arms in ARMS.items():
        for form, column in arms:
            assert compiled(form(literal_column(column))) in bodies[name], (name, column)
        assert "NULLIF(current_setting('app.tenant_id', true), '')::uuid" in bodies[name]
    assert "OPERATOR(extensions.<%)" in bodies["search_order_ids"]
    for name, count in ARM_COUNTS.items():
        arms = bodies[name].split("\nUNION ")
        assert len(arms) == count, name
        for arm in arms:
            source = re.search(r"\nFROM \w+ (\w+), t, p \n", arm)
            assert source is not None, (name, arm)
            assert f"WHERE {source[1]}.tenant_id = t.id AND " in arm, (name, arm)


def test_the_word_expression_can_use_its_trigram_index(owner: Engine) -> None:
    query = (
        select(literal_column("id"))
        .select_from(table("orders"))
        .where(word_start(literal_column("property_street"), "delgado"))
    )
    with owner.begin() as db:
        db.execute(text("SET LOCAL enable_seqscan = off"))
        plan = "\n".join(db.execute(text("EXPLAIN " + compiled(query))).scalars())
    assert "ix_orders_property_street_words" in plan


def rosa(http: TestClient) -> str:
    made = create(
        http,
        seed(http, code="AAA"),
        buyers=["Rosa Delgado"],
        client_file_number="ORD-SEARCH-1",
    )
    return made["id"]


def scope(company: UUID) -> RequestContext:
    return RequestContext(scope=Scope.TENANT, actor=SystemActor("t"), tenant_id=company)


async def lender_draft(engine: AsyncEngine, company: UUID, order: str) -> None:
    async with transaction(engine, scope(company)) as ctx:
        address = IntakeAddress(
            tenant_id=company, local_part=f"co-{uuid7().hex[-12:]}", active=True
        )
        ctx.db.add(address)
        await ctx.db.flush()
        message = IntakeMessage(
            tenant_id=company,
            address_id=address.id,
            provider="test",
            provider_event_id=uuid7().hex,
            received_at=ctx.now,
            from_address="desk@client.test",
            to_address="intake@company.test",
            subject="New order",
            text_body="Please search",
            content_hash=uuid7().hex,
            raw_size=0,
            status=MessageStatus.DRAFTED,
        )
        ctx.db.add(message)
        await ctx.db.flush()
        ctx.db.add(
            IntakeDraft(
                tenant_id=company,
                message_id=message.id,
                status=DraftStatus.READY,
                order_id=UUID(order),
                lender="Bluewater Home Loans",
            )
        )


async def test_a_company_never_gets_another_companys_ids_and_nobody_gets_any(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    company_engine: AsyncEngine,
    app: Engine,
) -> None:
    mine = rosa(admin(served, tenant))
    other = await provision(company_engine)
    PEOPLE[other] = await person(company_engine, other)
    theirs = rosa(admin(served, other))
    await lender_draft(company_engine, tenant, mine)
    await lender_draft(company_engine, other, theirs)

    async def found(ctx: RequestContext) -> set[str]:
        async with transaction(company_engine, ctx, read_only=True) as t:
            return {
                str(row)
                for sql, word in CALLS
                for row in (await t.db.execute(text(sql), {"w": word})).scalars()
            }

    async def lenders(company: UUID) -> set[str]:
        async with transaction(company_engine, scope(company), read_only=True) as t:
            held = await t.db.execute(text("SELECT search_draft_lender_ids('bluewater', false)"))
            return {str(row) for row in held.scalars()}

    assert await lenders(tenant) == {mine}
    assert await lenders(other) == {theirs}
    assert await found(scope(tenant)) == {mine}
    assert await found(scope(other)) == {theirs}
    assert await found(platform_context("t")) == set()
    with app.connect() as db:
        assert [
            row for sql, word in CALLS for row in db.execute(text(sql), {"w": word}).scalars()
        ] == []
