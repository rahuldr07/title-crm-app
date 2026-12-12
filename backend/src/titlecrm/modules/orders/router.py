from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.assignment import RuleDraft, assignment_settings_router
from titlecrm.modules.orders import budget, charges, desk, listing, queries, service, work
from titlecrm.modules.orders.planning import preview_assign_all, preview_order
from titlecrm.modules.orders.rules import Stage
from titlecrm.modules.orders.schemas import (
    AssignAll,
    AssignAllOut,
    AssignAllPreview,
    BudgetRiskQuery,
    BudgetRisks,
    CapacityOut,
    ClientQuality,
    CostCreate,
    CostOut,
    DayFilter,
    DepartmentQuality,
    DeskFilter,
    DeskOut,
    EntryPage,
    ExceptionsOut,
    GivenFilter,
    GivenOut,
    GiveOut,
    GiveOutOut,
    GiveOutPreview,
    MyWorkOut,
    NoteCreate,
    NoteOut,
    OrderCancel,
    OrderChange,
    OrderCreate,
    OrderDetail,
    OrderFilter,
    OrderList,
    OrderListQuery,
    OrderMove,
    OrderNeighbours,
    OrderOut,
    OrderPreview,
    OrderQuery,
    OrderReopen,
    PersonQuality,
    PersonRange,
    QualityRange,
    QualitySettingsOut,
    QualitySettingsUpdate,
    RatingCreate,
    RatingEntry,
    RatingOut,
    ReplaceOut,
    RulePreview,
    StageAssign,
    StageUnassign,
    TimeRange,
    TimeWorked,
    WaitingOut,
    WorkFilter,
)

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.get("")
async def list_orders(
    wanted: Annotated[OrderFilter, fastapi.Query()], ctx: Query
) -> list[OrderOut]:
    return await queries.orders(ctx, wanted)


@router.get("/list")
async def order_list(wanted: Annotated[OrderListQuery, fastapi.Query()], ctx: Query) -> OrderList:
    return await listing.list_orders(ctx, wanted)


@router.get("/budget-risks")
async def budget_risks(
    wanted: Annotated[BudgetRiskQuery, fastapi.Query()], ctx: Query
) -> BudgetRisks:
    return await budget.budget_risks(ctx, wanted)


@router.get("/desk")
async def work_desk(wanted: Annotated[DeskFilter, fastapi.Query()], ctx: Query) -> DeskOut:
    return await desk.work_desk(ctx, wanted)


@router.get("/time-worked")
async def time_worked(
    wanted: Annotated[TimeRange, fastapi.Query()], ctx: Query
) -> list[TimeWorked]:
    return await work.time_worked(ctx, wanted)


@router.post("/add", status_code=201)
async def create_order(body: OrderCreate, ctx: Command) -> OrderDetail:
    return await service.create_order(ctx, body)


@router.post("/preview")
async def preview(body: OrderCreate, ctx: Query) -> OrderPreview:
    return await preview_order(ctx, body)


@router.get("/{order_id:uuid}")
async def get_order(order_id: UUID, ctx: Query) -> OrderDetail:
    return await queries.order(ctx, order_id)


@router.get("/{order_id:uuid}/neighbours")
async def order_neighbours(
    order_id: UUID, wanted: Annotated[OrderQuery, fastapi.Query()], ctx: Query
) -> OrderNeighbours:
    return await listing.neighbours(ctx, order_id, wanted)


@router.post("/{order_id:uuid}/change")
async def change_order(order_id: UUID, body: OrderChange, ctx: Command) -> OrderDetail:
    return await service.change_order(ctx, order_id, body)


@router.post("/{order_id:uuid}/notes/add", status_code=201)
async def add_note(order_id: UUID, body: NoteCreate, ctx: Command) -> NoteOut:
    return await service.add_note(ctx, order_id, body)


@router.post("/{order_id:uuid}/notes/{note_id:uuid}/remove", status_code=204)
async def remove_note(order_id: UUID, note_id: UUID, ctx: Command) -> None:
    await service.remove_note(ctx, order_id, note_id)


@router.post("/{order_id:uuid}/costs/add", status_code=201)
async def add_cost(order_id: UUID, body: CostCreate, ctx: Command) -> CostOut:
    return await charges.add_cost(ctx, order_id, body)


@router.post("/{order_id:uuid}/costs/{cost_id:uuid}/remove", status_code=204)
async def remove_cost(order_id: UUID, cost_id: UUID, ctx: Command) -> None:
    await charges.remove_cost(ctx, order_id, cost_id)


@router.post("/{order_id:uuid}/move")
async def move_order(order_id: UUID, body: OrderMove, ctx: Command) -> OrderOut:
    return await service.move_order(ctx, order_id, body)


@router.post("/{order_id:uuid}/cancel")
async def cancel_order(order_id: UUID, body: OrderCancel, ctx: Command) -> OrderOut:
    return await service.cancel_order(ctx, order_id, body)


@router.post("/{order_id:uuid}/reopen")
async def reopen_order(order_id: UUID, body: OrderReopen, ctx: Command) -> OrderOut:
    return await service.reopen_order(ctx, order_id, body)


@router.get("/{order_id:uuid}/ratings")
async def order_ratings(order_id: UUID, ctx: Query) -> list[RatingOut]:
    return await queries.order_ratings(ctx, order_id)


@router.post("/{order_id:uuid}/ratings/rate")
async def rate_order(order_id: UUID, body: RatingCreate, ctx: Command) -> RatingOut:
    return await service.rate_order(ctx, order_id, body)


quality_router = APIRouter(prefix="/api/quality", tags=["quality"])


@quality_router.get("/settings")
async def quality_settings(ctx: Query) -> QualitySettingsOut:
    return await queries.quality_settings(ctx)


@quality_router.post("/settings/change")
async def change_quality_settings(body: QualitySettingsUpdate, ctx: Command) -> QualitySettingsOut:
    return await service.change_quality_settings(ctx, body)


@quality_router.get("/people")
async def quality_by_person(
    wanted: Annotated[PersonRange, fastapi.Query()], ctx: Query
) -> list[PersonQuality]:
    return await queries.quality_by_person(ctx, wanted)


@quality_router.get("/departments")
async def quality_by_department(
    wanted: Annotated[QualityRange, fastapi.Query()], ctx: Query
) -> list[DepartmentQuality]:
    return await queries.quality_by_department(ctx, wanted)


@quality_router.get("/clients")
async def quality_by_client(
    wanted: Annotated[QualityRange, fastapi.Query()], ctx: Query
) -> list[ClientQuality]:
    return await queries.quality_by_client(ctx, wanted)


@quality_router.get("/entries")
async def quality_entries(
    wanted: Annotated[EntryPage, fastapi.Query()], ctx: Query
) -> list[RatingEntry]:
    return await queries.quality_entries(ctx, wanted)


assignment_router = APIRouter(prefix="/api/assignment", tags=["assignment"])


@assignment_router.get("/exceptions")
async def assignment_exceptions(ctx: Query) -> ExceptionsOut:
    return await queries.exceptions(ctx)


@assignment_router.get("/capacity")
async def assignment_capacity(
    wanted: Annotated[DayFilter, fastapi.Query()], ctx: Query
) -> CapacityOut:
    return await queries.capacity(ctx, wanted)


@assignment_router.get("/my-work")
async def my_work(wanted: Annotated[WorkFilter, fastapi.Query()], ctx: Query) -> MyWorkOut:
    return await queries.my_work(ctx, wanted)


@assignment_router.post("/rules/preview")
async def preview_rule(body: RuleDraft, ctx: Query) -> RulePreview:
    return await queries.preview_rule(ctx, body)


@assignment_router.get("/waiting")
async def waiting_orders(ctx: Query) -> WaitingOut:
    return await queries.waiting(ctx)


@assignment_router.get("/given")
async def given_out(wanted: Annotated[GivenFilter, fastapi.Query()], ctx: Query) -> GivenOut:
    return await queries.given(ctx, wanted)


@assignment_router.post("/give-out/preview")
async def preview_give_out(body: GiveOutPreview, ctx: Query) -> GiveOutOut:
    return await service.give_out(ctx, body, commit=False)


@assignment_router.post("/give-out")
async def give_out(body: GiveOut, ctx: Command) -> GiveOutOut:
    return await service.give_out(ctx, body, commit=True)


@assignment_router.post("/replace")
async def replace_now(ctx: Command) -> ReplaceOut:
    return await service.replace_now(ctx)


@router.post("/{order_id:uuid}/stages/{stage}/assign")
async def assign_stage(order_id: UUID, stage: Stage, body: StageAssign, ctx: Command) -> OrderOut:
    return await service.assign_stage(ctx, order_id, stage, body)


@router.post("/{order_id:uuid}/stages/{stage}/reassign")
async def reassign_stage(order_id: UUID, stage: Stage, body: StageAssign, ctx: Command) -> OrderOut:
    return await service.reassign_stage(ctx, order_id, stage, body)


@router.post("/{order_id:uuid}/stages/{stage}/start")
async def start_work(order_id: UUID, stage: Stage, ctx: Command) -> OrderOut:
    return await work.start_work(ctx, order_id, stage)


@router.post("/{order_id:uuid}/stages/{stage}/pause")
async def pause_work(order_id: UUID, stage: Stage, ctx: Command) -> OrderOut:
    return await work.pause_work(ctx, order_id, stage)


@router.post("/{order_id:uuid}/stages/assign-all/preview")
async def preview_assign_all_stages(order_id: UUID, ctx: Query) -> AssignAllPreview:
    return await preview_assign_all(ctx, order_id)


@router.post("/{order_id:uuid}/stages/assign-all")
async def assign_all_stages(order_id: UUID, body: AssignAll, ctx: Command) -> AssignAllOut:
    return await service.assign_all(ctx, order_id, body)


@router.post("/{order_id:uuid}/stages/{stage}/unassign")
async def unassign_stage(
    order_id: UUID, stage: Stage, ctx: Command, body: StageUnassign | None = None
) -> OrderOut:
    return await service.unassign_stage(ctx, order_id, stage, body or StageUnassign())


assignment_router.include_router(assignment_settings_router)
