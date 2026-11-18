from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict
from titlecrm.modules.company.models import (
    OrderStatus,
    StageAccess,
    StatusKind,
    WaitingRule,
    WorkflowSettings,
)
from titlecrm.modules.company.schemas import (
    StageAccessOut,
    WaitingStatusOut,
    WaitRuleOut,
    WorkflowOut,
)


@dataclass(frozen=True, slots=True)
class WaitingRuleFact:
    status: str
    stage: str
    who: str


@dataclass(frozen=True, slots=True)
class StageAccessFact:
    stage: str
    department_id: UUID
    access: str


async def waiting_rules(ctx: RequestContext) -> list[WaitingRuleFact]:
    rows = await ctx.db.execute(
        select(OrderStatus.code, WaitingRule.stage, WaitingRule.who)
        .join(OrderStatus, OrderStatus.id == WaitingRule.status_id)
        .order_by(OrderStatus.position, WaitingRule.stage)
    )
    return [WaitingRuleFact(code, stage.value, who.value) for code, stage, who in rows.tuples()]


async def stage_access(ctx: RequestContext) -> list[StageAccessFact]:
    rows = await ctx.db.scalars(
        select(StageAccess).order_by(StageAccess.stage, StageAccess.department_id)
    )
    return [StageAccessFact(row.stage.value, row.department_id, row.access.value) for row in rows]


async def workflow(ctx: RequestContext) -> WorkflowOut:
    ctx.require("orders.view")
    found = await ctx.db.scalar(select(WorkflowSettings))
    if found is None:
        raise Conflict("company.workflow_missing", "This company has no workflow settings yet.")
    statuses = await ctx.db.scalars(
        select(OrderStatus)
        .where(OrderStatus.kind == StatusKind.EXCEPTION)
        .order_by(OrderStatus.position, OrderStatus.id)
    )
    return WorkflowOut(
        version=found.version,
        statuses=[
            WaitingStatusOut(
                id=row.id,
                code=row.code,
                name=row.name,
                needs_reason=row.needs_reason,
                pauses_clock=row.pauses_clock,
                waiting_on=row.waiting_on,
                retired=row.retired_at is not None,
            )
            for row in statuses
        ],
        waits=[
            WaitRuleOut.model_validate(rule, from_attributes=True)
            for rule in await waiting_rules(ctx)
        ],
        access=[
            StageAccessOut.model_validate(row, from_attributes=True)
            for row in await stage_access(ctx)
        ],
        scale=found.scale_words,
    )
