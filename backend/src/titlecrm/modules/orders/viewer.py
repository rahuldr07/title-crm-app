from typing import Literal, cast
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.charges import NOT_YOUR_CHARGE_STAGE, closed
from titlecrm.modules.orders.loading import (
    NOT_YOUR_ORDER,
    holder_of,
    load_statuses,
    load_waits,
    may_charge,
    may_work,
    state_of,
    works_of,
)
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.orders.ratings import missing_ratings, quality_row
from titlecrm.modules.orders.schemas import TargetOut, ViewerOut

type Kind = Literal["main", "exception", "terminal"]
NO_MOVE = "You can open this order but not move it."
NO_RATING = "Only QC staff and leads rate a stage; you can read the ratings."


async def _targets(
    ctx: RequestContext, order: Order, statuses: tuple[rules.Status, ...], rates: bool
) -> list[TargetOut]:
    if "orders.move.own" not in ctx.capabilities:
        return []
    state = state_of(order)
    lead = "orders.move" in ctx.capabilities
    waits = await load_waits(ctx)
    mover = rules.Mover(
        await holder_of(ctx, order, statuses), ctx.user_id, await works_of(ctx, ctx.user_id)
    )
    found: list[TargetOut] = []
    for code in rules.allowed_targets(state, statuses):
        target = next(s for s in statuses if s.code == code)
        seen = rules.Seen(order.status_code, order.lock_version, code, "-", None)
        change = rules.move(state, statuses, seen, ctx.now)
        if isinstance(change, Refusal):
            continue
        if not lead and rules.own_move(state, statuses, waits, seen, mover) is not None:
            continue
        unrated = await missing_ratings(ctx, order.id, change.finish_stages, code == rules.SENT)
        if unrated is not None and not rates:
            continue
        back = target.kind == rules.MAIN and rules.goes_back(statuses, order.status_code, code)
        found.append(
            TargetOut(
                code=code,
                kind=cast(Kind, target.kind),
                needs_reason=target.needs_reason or back,
                needs_rating=unrated is not None,
            )
        )
    return found


def _start(order: Order, held: dict[rules.Stage, OrderStage], me: UUID | None) -> Refusal | None:
    stage = rules.STAGE_OF_STATUS.get(order.status_code)
    row = held.get(stage) if stage is not None else None
    if stage is None or row is None:
        return rules.not_holder(None, me)
    return rules.work_refusal(
        row.assignee_id, me, stage, order.status_code, order.paused_at is not None
    )


async def _rating(
    ctx: RequestContext, order: Order, held: dict[rules.Stage, OrderStage]
) -> Refusal | None:
    if "quality.rate.own" not in ctx.capabilities:
        return Refusal(RefusalKind.FORBIDDEN, "permissions.missing", NO_RATING)
    threshold = (await quality_row(ctx)).defect_threshold
    first: Refusal | None = None
    for stage in rules.RATED_STAGES:
        work, checker = held[stage], held[rules.CHECKER_OF[stage]]
        refusal = rules.rate(
            rules.RateFacts(
                order.status_code,
                ctx.user_id or UUID(int=0),
                work.status is rules.StageStatus.FINISHED,
                work.finished_by_id,
                checker.status,
                checker.finished_by_id,
                checker.assignee_id,
                "quality.rate" in ctx.capabilities,
                rules.SCORE_MAX,
                threshold,
                None,
            )
        )
        if refusal is None:
            return None
        first = first or refusal
    return first


async def viewer_of(ctx: RequestContext, order: Order) -> ViewerOut:
    statuses = await load_statuses(ctx)
    held = {
        s.stage: s
        for s in await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order.id))
    }
    rating = await _rating(ctx, order, held)
    targets = await _targets(ctx, order, statuses, rating is None)
    working = await may_work(ctx, order)
    start = _start(order, held, ctx.user_id)
    locked = rules.check_edit(
        state_of(order), statuses, rules.Seen(order.status_code, order.lock_version)
    )
    shut = closed(order)
    charging = shut is None and await may_charge(ctx, order)
    refusals = {
        "move": None if targets else locked.detail if locked else NO_MOVE,
        "start": start.detail if start is not None else None if working else NOT_YOUR_ORDER,
        "note": None if working else NOT_YOUR_ORDER,
        "rate": rating.detail if rating is not None else None,
        "add_charge": None if charging else shut or NOT_YOUR_CHARGE_STAGE,
    }
    return ViewerOut(
        targets=targets,
        may_start=start is None and working,
        may_note=working,
        may_rate=rating is None,
        may_add_charge=charging,
        refusals={action: why for action, why in refusals.items() if why is not None},
    )
