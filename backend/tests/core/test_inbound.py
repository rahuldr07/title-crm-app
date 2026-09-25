import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import run_jobs
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.inbound import handled, receive, unhandled
from titlecrm.core.jobs import Work, task
from titlecrm.core.models import InboundEvent

HANDLED: list[UUID] = []


@task("tests.handle_event")
async def handle(work: Work, event: UUID) -> None:
    HANDLED.append(event)
    async with work.write() as ctx:
        await handled(ctx, event)


async def deliver(engine: AsyncEngine, ctx: RequestContext, event_id: str) -> bool:
    async with transaction(engine, ctx) as scoped:
        return await receive(scoped, "resend", event_id, {"id": event_id}, "tests.handle_event")


async def test_a_retried_delivery_is_stored_and_handled_once(
    company_engine: AsyncEngine, ctx: RequestContext, jobs: None
) -> None:
    assert await deliver(company_engine, ctx, "evt_1") is True
    assert await deliver(company_engine, ctx, "evt_1") is False
    await run_jobs(company_engine)
    async with transaction(company_engine, ctx) as scoped:
        events = (await scoped.db.scalars(select(InboundEvent))).all()
    assert len(events) == 1
    assert events[0].handled_at is not None
    assert HANDLED.count(events[0].id) == 1


async def test_events_left_unhandled_for_ten_minutes_raise_an_alert(
    company_engine: AsyncEngine,
    ctx: RequestContext,
    owner: Engine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    await deliver(company_engine, ctx, "evt_stuck")
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE inbound_events SET created_at = now() - interval '11 minutes'"
                " WHERE tenant_id = :tenant"
            ),
            {"tenant": ctx.tenant_id},
        )
    with caplog.at_level(logging.ERROR, logger="titlecrm.inbound"):
        stale = await unhandled(company_engine, datetime.now(UTC) + timedelta(seconds=1))
    assert stale >= 1
    assert "still unhandled" in caplog.text
