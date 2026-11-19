from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.attendance import queries, service
from titlecrm.modules.attendance.schemas import (
    CorrectionCreate,
    CorrectionOut,
    DayFilter,
    DayOut,
    DecisionCreate,
    EntrySet,
    LateOut,
    LateReasonCreate,
    LateWaive,
    LocationSet,
    OvertimeCreate,
    OvertimeOut,
    PatternSet,
    PendingFilter,
    PunchCreate,
    PunchOut,
    RosterFilter,
    RosterRowOut,
    SettingsOut,
    SettingsUpdate,
    ShiftCreate,
    ShiftOut,
    ShiftUpdate,
    SiteCreate,
    SiteOut,
    SiteUpdate,
    SwapCreate,
    SwapOut,
    SwapResponse,
    TodayOut,
)

router = APIRouter(prefix="/api/attendance", tags=["attendance"])


@router.get("/sites")
async def list_sites(ctx: Query) -> list[SiteOut]:
    return await queries.sites(ctx)


@router.post("/sites/add", status_code=201)
async def create_site(body: SiteCreate, ctx: Command) -> SiteOut:
    return await service.create_site(ctx, body)


@router.post("/sites/{site_id:uuid}/change")
async def change_site(site_id: UUID, body: SiteUpdate, ctx: Command) -> SiteOut:
    return await service.change_site(ctx, site_id, body)


@router.post("/sites/{site_id:uuid}/remove", status_code=204)
async def remove_site(site_id: UUID, ctx: Command) -> None:
    await service.remove_site(ctx, site_id)


@router.get("/shifts")
async def list_shifts(ctx: Query) -> list[ShiftOut]:
    return await queries.shifts(ctx)


@router.post("/shifts/add", status_code=201)
async def create_shift(body: ShiftCreate, ctx: Command) -> ShiftOut:
    return await service.create_shift(ctx, body)


@router.post("/shifts/{shift_id:uuid}/change")
async def change_shift(shift_id: UUID, body: ShiftUpdate, ctx: Command) -> ShiftOut:
    return await service.change_shift(ctx, shift_id, body)


@router.post("/shifts/{shift_id:uuid}/retire", status_code=204)
async def retire_shift(shift_id: UUID, ctx: Command) -> None:
    await service.retire_shift(ctx, shift_id)


@router.get("/roster")
async def get_roster(
    wanted: Annotated[RosterFilter, fastapi.Query()], ctx: Query
) -> list[RosterRowOut]:
    return await queries.roster(ctx, wanted)


@router.post("/roster/pattern", status_code=204)
async def set_pattern(body: PatternSet, ctx: Command) -> None:
    await service.set_pattern(ctx, body)


@router.post("/roster/entry", status_code=204)
async def set_entry(body: EntrySet, ctx: Command) -> None:
    await service.set_entry(ctx, body)


@router.get("/settings")
async def get_settings(ctx: Query) -> SettingsOut:
    return await queries.settings(ctx)


@router.post("/settings/change")
async def change_settings(body: SettingsUpdate, ctx: Command) -> SettingsOut:
    return await service.change_settings(ctx, body)


@router.get("/today")
async def get_today(ctx: Query) -> TodayOut:
    return await queries.today(ctx)


@router.post("/punch", status_code=201)
async def punch(body: PunchCreate, ctx: Command) -> PunchOut:
    return await service.punch(ctx, body)


@router.post("/location", status_code=204)
async def set_location(body: LocationSet, ctx: Command) -> None:
    await service.set_location(ctx, body)


@router.get("/days")
async def list_days(wanted: Annotated[DayFilter, fastapi.Query()], ctx: Query) -> list[DayOut]:
    return await queries.days(ctx, wanted)


@router.get("/punches")
async def list_punches(wanted: Annotated[DayFilter, fastapi.Query()], ctx: Query) -> list[PunchOut]:
    return await queries.punches(ctx, wanted)


@router.get("/late")
async def list_late(wanted: Annotated[DayFilter, fastapi.Query()], ctx: Query) -> list[LateOut]:
    return await queries.late_logins(ctx, wanted)


@router.post("/late/reason", status_code=204)
async def add_late_reason(body: LateReasonCreate, ctx: Command) -> None:
    await service.add_late_reason(ctx, body)


@router.post("/late/waive", status_code=204)
async def waive_late(body: LateWaive, ctx: Command) -> None:
    await service.waive_late(ctx, body)


@router.get("/corrections")
async def list_corrections(
    wanted: Annotated[PendingFilter, fastapi.Query()], ctx: Query
) -> list[CorrectionOut]:
    return await queries.corrections(ctx, wanted)


@router.post("/corrections/add", status_code=201)
async def request_correction(body: CorrectionCreate, ctx: Command) -> CorrectionOut:
    return await service.request_correction(ctx, body)


@router.post("/corrections/{correction_id:uuid}/decide", status_code=204)
async def decide_correction(correction_id: UUID, body: DecisionCreate, ctx: Command) -> None:
    await service.decide_correction(ctx, correction_id, body)


@router.get("/overtime")
async def list_overtime(
    wanted: Annotated[PendingFilter, fastapi.Query()], ctx: Query
) -> list[OvertimeOut]:
    return await queries.overtime(ctx, wanted)


@router.post("/overtime/add", status_code=201)
async def claim_overtime(body: OvertimeCreate, ctx: Command) -> OvertimeOut:
    return await service.claim_overtime(ctx, body)


@router.post("/overtime/{claim_id:uuid}/decide", status_code=204)
async def decide_overtime(claim_id: UUID, body: DecisionCreate, ctx: Command) -> None:
    await service.decide_overtime(ctx, claim_id, body)


@router.get("/swaps")
async def list_swaps(
    wanted: Annotated[PendingFilter, fastapi.Query()], ctx: Query
) -> list[SwapOut]:
    return await queries.swaps(ctx, wanted)


@router.post("/swaps/add", status_code=201)
async def request_swap(body: SwapCreate, ctx: Command) -> SwapOut:
    return await service.request_swap(ctx, body)


@router.post("/swaps/{swap_id:uuid}/respond", status_code=204)
async def respond_to_swap(swap_id: UUID, body: SwapResponse, ctx: Command) -> None:
    await service.respond_to_swap(ctx, swap_id, body)


@router.post("/swaps/{swap_id:uuid}/decide", status_code=204)
async def decide_swap(swap_id: UUID, body: DecisionCreate, ctx: Command) -> None:
    await service.decide_swap(ctx, swap_id, body)
