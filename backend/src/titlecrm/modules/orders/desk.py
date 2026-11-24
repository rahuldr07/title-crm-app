from collections import Counter
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime, time
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Forbidden
from titlecrm.modules.attendance import on_the_clock
from titlecrm.modules.company import staff_zone, stage_access
from titlecrm.modules.leave import on_leave
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.models import Order, OrderEvent, OrderStage
from titlecrm.modules.orders.schemas import (
    DeskDepartmentOut,
    DeskFilter,
    DeskOut,
    DeskPersonOut,
    DeskWorkOut,
)
from titlecrm.modules.staff import Colleague, colleagues, department_facts, member_of_account

DONE_STATUSES = (rules.SENT, rules.CANCELED)
ACTION_WORDS = {
    rules.Logged.CREATED: "took in",
    rules.Logged.MOVED: "moved",
    rules.Logged.CANCELLED: "cancelled",
    rules.Logged.REOPENED: "reopened",
    rules.Logged.RATED: "rated",
    rules.Logged.PLACED: "assigned",
    rules.Logged.CHANGED: "edited",
    rules.Logged.WORK_STARTED: "started",
    rules.Logged.WORK_STOPPED: "stopped",
    rules.Logged.NOTE_ADDED: "noted",
    rules.Logged.CHARGE_RECORDED: "recorded a charge",
    rules.Logged.CHARGE_REMOVED: "removed a charge",
    rules.Logged.WAIT_STARTED: "set waiting",
    rules.Logged.WAIT_ENDED: "lifted a wait",
}


async def _reach(
    ctx: RequestContext, me: Colleague | None
) -> tuple[set[UUID], list[DeskDepartmentOut]]:
    facts = await department_facts(ctx)
    mine = me.department_ids if me else frozenset()
    access = await stage_access(ctx)
    seen = {a.stage for a in access if a.access == "sees" and a.department_id in mine}
    checked = {a.department_id for a in access if a.access == "works" and a.stage in seen}
    scope = ctx.scope_of("assign.view")
    if scope is PermissionScope.COMPANY:
        visible = {d.id for d in facts}
    elif scope is PermissionScope.DEPARTMENT:
        visible = set(mine) | checked
    else:
        visible = checked
    return visible, [DeskDepartmentOut(id=d.id, name=d.name) for d in facts if d.id in visible]


async def work_desk(ctx: RequestContext, wanted: DeskFilter) -> DeskOut:
    ctx.require("orders.view")
    member = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    everyone = [p for p in await colleagues(ctx) if p.status != "left" and p.account_id]
    me = next((p for p in everyone if p.id == member), None)
    visible, departments = await _reach(ctx, me)
    if wanted.department_id is not None:
        if wanted.department_id not in visible:
            raise Forbidden(
                "orders.desk_not_yours", "You can follow only your own team and the one you check."
            )
        visible = {wanted.department_id}
    people = [
        p
        for p in everyone
        if p.department_ids & visible or (p.id == member and wanted.department_id is None)
    ]
    seen = await _presence(ctx, people)
    out: list[DeskPersonOut] = []
    for p in people:
        account = p.account_id
        if account is None:
            continue
        acted = seen.last.get(account)
        out.append(
            DeskPersonOut(
                account_id=account,
                name=p.full_name,
                department_ids=sorted(p.department_ids),
                state=seen.state(p),
                working=seen.working.get(account),
                last_action_at=acted[0] if acted else None,
                last_action=acted[1] if acted else None,
                to_do=seen.to_do[account],
                behind=seen.behind[account],
                finished_today=seen.finished[account],
            )
        )
    return DeskOut(as_of=ctx.now, departments=departments, people=out)


@dataclass(frozen=True, slots=True)
class Seen:
    now: datetime
    working: dict[UUID, DeskWorkOut]
    to_do: Counter[UUID]
    behind: Counter[UUID]
    finished: Counter[UUID | None]
    last: dict[UUID, tuple[datetime, str]]
    clock: dict[UUID, datetime]
    away: set[UUID]

    def state(self, p: Colleague) -> rules.DeskState:
        account = p.account_id
        acted = self.last.get(account) if account else None
        return rules.desk_state(
            rules.Presence(
                self.clock.get(p.id),
                p.id in self.away,
                account in self.working,
                self.to_do[account] if account else 0,
                acted[0] if acted else None,
            ),
            self.now,
        )


async def _presence(ctx: RequestContext, people: list[Colleague]) -> Seen:
    ids = [p.account_id for p in people if p.account_id]
    tz = zone(await staff_zone(ctx))
    today = local_date(ctx.now, tz)
    day_start = datetime.combine(today, time(0), tz)

    working: dict[UUID, DeskWorkOut] = {}
    for stage, order in await ctx.db.execute(
        select(OrderStage, Order)
        .join(Order, Order.id == OrderStage.order_id)
        .where(OrderStage.assignee_id.in_(ids), OrderStage.working_since.is_not(None))
    ):
        if stage.assignee_id is not None and stage.working_since is not None:
            working[stage.assignee_id] = DeskWorkOut(
                order_id=order.id,
                number=order.number,
                address=f"{order.property_street}, {order.property_city}",
                stage=stage.stage,
                since=stage.working_since,
                checkpoint_at=stage.checkpoint_at,
            )

    to_do: Counter[UUID] = Counter()
    behind: Counter[UUID] = Counter()
    for assignee, stage, status, checkpoint in await ctx.db.execute(
        select(
            OrderStage.assignee_id, OrderStage.stage, Order.status_code, OrderStage.checkpoint_at
        )
        .join(Order, Order.id == OrderStage.order_id)
        .where(
            OrderStage.assignee_id.in_(ids),
            OrderStage.status != rules.StageStatus.FINISHED,
            Order.status_code.not_in(DONE_STATUSES),
        )
    ):
        if rules.STAGE_OF_STATUS.get(status) is stage:
            to_do[assignee] += 1
            if checkpoint is not None and checkpoint < ctx.now:
                behind[assignee] += 1

    finished = Counter(
        await ctx.db.scalars(
            select(OrderStage.finished_by_id).where(
                OrderStage.finished_by_id.in_(ids), OrderStage.finished_at >= day_start
            )
        )
    )

    last: dict[UUID, tuple[datetime, str]] = {}
    for actor, kind, at, number in await ctx.db.execute(
        select(OrderEvent.actor_id, OrderEvent.kind, OrderEvent.occurred_at, Order.number)
        .join(Order, Order.id == OrderEvent.order_id)
        .where(OrderEvent.actor_id.in_(ids), OrderEvent.occurred_at >= day_start)
        .order_by(OrderEvent.occurred_at.desc())
    ):
        if actor is not None and actor not in last:
            last[actor] = (at, f"{ACTION_WORDS.get(kind, kind.value)} · {number}")

    members = [p.id for p in people]
    return Seen(
        ctx.now,
        working,
        to_do,
        behind,
        finished,
        last,
        await on_the_clock(ctx, members),
        set(await on_leave(ctx, members, today)),
    )


@dataclass(frozen=True, slots=True)
class WorkMark:
    order_id: UUID
    number: str
    stage: rules.Stage
    since: datetime


async def working_now(ctx: RequestContext, accounts: Collection[UUID]) -> dict[UUID, WorkMark]:
    rows = await ctx.db.execute(
        select(
            OrderStage.assignee_id,
            Order.id,
            Order.number,
            OrderStage.stage,
            OrderStage.working_since,
        )
        .join(Order, Order.id == OrderStage.order_id)
        .where(OrderStage.assignee_id.in_(list(accounts)), OrderStage.working_since.is_not(None))
    )
    return {
        who: WorkMark(order, number, stage, since)
        for who, order, number, stage, since in rows.tuples()
        if who is not None and since is not None
    }


async def holder_states(
    ctx: RequestContext, accounts: Collection[UUID]
) -> dict[UUID, rules.DeskState]:
    if not accounts:
        return {}
    people = [p for p in await colleagues(ctx) if p.account_id in accounts]
    seen = await _presence(ctx, people)
    return {p.account_id: seen.state(p) for p in people if p.account_id}
