from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.leave import queries, service
from titlecrm.modules.leave.schemas import (
    AdjustmentCreate,
    AdjustmentOut,
    AllowanceSet,
    BalancesOut,
    CalendarOut,
    CompClaim,
    CompOffFilter,
    CompOffOut,
    CoverRuleOut,
    CoverRuleSet,
    DayFilter,
    DecisionCreate,
    EligibleOut,
    IsoDay,
    LeaveDayOut,
    PatternOut,
    PolicyOut,
    PolicyUpdate,
    PreviewCreate,
    PreviewOut,
    RangeFilter,
    RequestCreate,
    RequestFilter,
    RequestOut,
    TypeCreate,
    TypeOut,
    TypeUpdate,
)

router = APIRouter(prefix="/api/leave", tags=["leave"])


@router.get("/types")
async def list_types(ctx: Query) -> list[TypeOut]:
    return await queries.types(ctx)


@router.post("/types/add", status_code=201)
async def create_type(body: TypeCreate, ctx: Command) -> TypeOut:
    return await service.create_type(ctx, body)


@router.post("/types/install-defaults", status_code=201)
async def install_default_types(ctx: Command) -> list[TypeOut]:
    return await service.install_default_types(ctx)


@router.post("/types/{type_id:uuid}/change")
async def change_type(type_id: UUID, body: TypeUpdate, ctx: Command) -> TypeOut:
    return await service.change_type(ctx, type_id, body)


@router.post("/types/{type_id:uuid}/retire", status_code=204)
async def retire_type(type_id: UUID, ctx: Command) -> None:
    await service.retire_type(ctx, type_id)


@router.get("/policy")
async def get_policy(ctx: Query) -> PolicyOut:
    return await queries.policy(ctx)


@router.post("/policy/change")
async def change_policy(body: PolicyUpdate, ctx: Command) -> PolicyOut:
    return await service.change_policy(ctx, body)


@router.get("/cover-rules")
async def list_cover_rules(ctx: Query) -> list[CoverRuleOut]:
    return await queries.cover_rule_list(ctx)


@router.post("/cover-rules/set", status_code=204)
async def set_cover_rule(body: CoverRuleSet, ctx: Command) -> None:
    await service.set_cover_rule(ctx, body)


@router.get("/balances")
async def get_balances(
    ctx: Query, staff_member_id: UUID | None = None, on: IsoDay | None = None
) -> BalancesOut:
    return await queries.balances(ctx, staff_member_id, on)


@router.post("/allowance/set", status_code=204)
async def set_allowance(body: AllowanceSet, ctx: Command) -> None:
    await service.set_allowance(ctx, body)


@router.post("/adjustments/add", status_code=201)
async def add_adjustment(body: AdjustmentCreate, ctx: Command) -> AdjustmentOut:
    return await service.add_adjustment(ctx, body)


@router.post("/preview")
async def preview_request(body: PreviewCreate, ctx: Query) -> PreviewOut:
    return await queries.preview(ctx, body)


@router.get("/requests")
async def list_requests(
    wanted: Annotated[RequestFilter, fastapi.Query()], ctx: Query
) -> list[RequestOut]:
    return await queries.requests(ctx, wanted)


@router.post("/requests/add", status_code=201)
async def create_request(body: RequestCreate, ctx: Command) -> RequestOut:
    return await service.create_request(ctx, body)


@router.post("/requests/{request_id:uuid}/decide", status_code=204)
async def decide_request(request_id: UUID, body: DecisionCreate, ctx: Command) -> None:
    await service.decide_request(ctx, request_id, body)


@router.post("/requests/{request_id:uuid}/cancel", status_code=204)
async def cancel_request(request_id: UUID, ctx: Command) -> None:
    await service.cancel_request(ctx, request_id)


@router.get("/calendar")
async def get_calendar(wanted: Annotated[RangeFilter, fastapi.Query()], ctx: Query) -> CalendarOut:
    return await queries.calendar(ctx, wanted)


@router.get("/days")
async def list_days(wanted: Annotated[DayFilter, fastapi.Query()], ctx: Query) -> list[LeaveDayOut]:
    return await queries.leave_days(ctx, wanted)


@router.get("/patterns")
async def list_patterns(ctx: Query) -> list[PatternOut]:
    return await queries.patterns(ctx)


@router.get("/comp-offs")
async def list_comp_offs(
    wanted: Annotated[CompOffFilter, fastapi.Query()], ctx: Query
) -> list[CompOffOut]:
    return await queries.comp_offs(ctx, wanted)


@router.get("/comp-offs/eligible")
async def list_eligible(ctx: Query) -> list[EligibleOut]:
    return await queries.comp_off_eligible(ctx)


@router.post("/comp-offs/claim", status_code=201)
async def claim_comp_off(body: CompClaim, ctx: Command) -> CompOffOut:
    return await service.claim_comp_off(ctx, body)


@router.post("/comp-offs/{comp_id:uuid}/decide", status_code=204)
async def decide_comp_off(comp_id: UUID, body: DecisionCreate, ctx: Command) -> None:
    await service.decide_comp_off(ctx, comp_id, body)
