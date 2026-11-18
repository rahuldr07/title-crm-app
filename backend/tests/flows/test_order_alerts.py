from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Engine

from tests.assignment.conftest import base, crew, served
from tests.flows.production import Desk, add, desk, fetch, moved
from tests.flows.test_order_waits import DOCS, at_typing
from tests.notifications.test_notifications import jobs_waiting, stored, work
from titlecrm.modules.notifications import jobs
from titlecrm.modules.notifications.models import Notification
from titlecrm.modules.orders import OrderAlert

__all__ = ["base", "crew", "desk", "served"]
JOB = "notifications.order_alert"
WRONG = "Vesting deed date, page 2"


def last_move(desk: Desk, order: dict[str, Any]) -> datetime:
    moves = [e for e in fetch(desk.as_(desk.admin), order)["events"] if e["kind"] == "moved"]
    return datetime.fromisoformat(moves[-1]["occurred_at"])


async def told(desk: Desk, account: UUID) -> list[str]:
    rows = await stored(desk.engine, desk.tenant, Notification)
    return [r.title for r in rows if r.account_id == account]


async def test_a_holder_wait_tells_the_leads_and_not_the_holder(desk: Desk, owner: Engine) -> None:
    admin = desk.as_(desk.admin)
    order, other = add(admin, desk.ids), add(admin, desk.ids)
    before = jobs_waiting(owner, desk.tenant, JOB)
    moved(desk.as_(desk.lead), other, "hold", "County is closed")
    assert jobs_waiting(owner, desk.tenant, JOB) == before

    sathya = desk.holder(order, "search")
    docs = moved(desk.as_(sathya), order, "doc_req", DOCS)
    assert jobs_waiting(owner, desk.tenant, JOB) == before + 1
    await jobs.announce_order_alert(
        work(desk.engine, desk.tenant, JOB),
        UUID(docs["id"]),
        OrderAlert.WAITED,
        last_move(desk, docs),
    )
    [title] = await told(desk, desk.admin.account)
    assert title.startswith(f"{docs['number']} is waiting on ")
    assert await told(desk, sathya.account) == []


async def test_the_holder_hears_of_a_send_back_and_a_resume_by_someone_else(
    desk: Desk, owner: Engine
) -> None:
    order = at_typing(desk)
    typist = desk.holder(order, "typing")
    order = moved(desk.as_(typist), order, "typing_qc")
    checker = desk.as_(desk.holder(order, "typing_qc"))
    before = jobs_waiting(owner, desk.tenant, JOB)
    order = moved(checker, order, "typing", WRONG)
    assert jobs_waiting(owner, desk.tenant, JOB) == before + 1
    await jobs.announce_order_alert(
        work(desk.engine, desk.tenant, JOB),
        UUID(order["id"]),
        OrderAlert.SENT_BACK,
        last_move(desk, order),
        typist.account,
    )

    lead = desk.as_(desk.lead)
    held = moved(lead, order, "hold", "Client asked us to wait")
    back = moved(lead, held, "typing")
    await jobs.announce_order_alert(
        work(desk.engine, desk.tenant, JOB),
        UUID(back["id"]),
        OrderAlert.RESUMED,
        last_move(desk, back),
        typist.account,
    )
    assert await told(desk, typist.account) == [
        f"{order['number']} came back to Typing",
        f"{order['number']} is back on Typing",
    ]
