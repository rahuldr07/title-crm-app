from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Response

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.schemas import Page
from titlecrm.modules.payroll import filing, queries, service
from titlecrm.modules.payroll.schemas import (
    AdjustmentCreate,
    AdjustmentOut,
    ClaimCreate,
    ClaimDecisionCreate,
    ClaimFilter,
    ClaimOut,
    CostOut,
    DeclarationFilter,
    DeclarationOut,
    DeclarationSet,
    ExportOut,
    Form138Filter,
    Form138Out,
    MyPayslipOut,
    PayslipOut,
    RateCreate,
    RateOut,
    RateUpdate,
    RegisterOut,
    RunCreate,
    RunDetailOut,
    RunFilter,
    RunOut,
    SettingsOut,
    SettingsPreviewCreate,
    SettingsPreviewOut,
    SettingsUpdate,
    SettlementCreate,
    SettlementOut,
    SettlementPay,
    StructureOut,
    StructureSet,
)

router = APIRouter(prefix="/api/payroll", tags=["payroll"])
slips_router = APIRouter(prefix="/api/payslips", tags=["payroll"])
routers = (router, slips_router)


@router.get("/rates")
async def list_rates(ctx: Query) -> list[RateOut]:
    return await queries.rates(ctx)


@router.post("/rates/add", status_code=201)
async def create_rate(body: RateCreate, ctx: Command) -> RateOut:
    return await service.create_rate(ctx, body)


@router.post("/rates/{rate_id:uuid}/change")
async def change_rate(rate_id: UUID, body: RateUpdate, ctx: Command) -> RateOut:
    return await service.change_rate(ctx, rate_id, body)


@router.post("/rates/{rate_id:uuid}/confirm")
async def confirm_rate(rate_id: UUID, ctx: Command) -> RateOut:
    return await service.confirm_rate(ctx, rate_id)


@router.get("/structures")
async def list_structures(ctx: Query) -> list[StructureOut]:
    return await queries.structures(ctx)


@router.post("/structures/set")
async def set_structure(body: StructureSet, ctx: Command) -> StructureOut:
    return await service.set_structure(ctx, body)


@router.get("/settings")
async def get_settings(ctx: Query) -> SettingsOut:
    return await queries.settings(ctx)


@router.post("/settings/change")
async def change_settings(body: SettingsUpdate, ctx: Command) -> SettingsOut:
    return await service.change_settings(ctx, body)


@router.post("/settings/preview")
async def preview_settings(body: SettingsPreviewCreate, ctx: Query) -> SettingsPreviewOut:
    return await queries.settings_preview(ctx, body)


@router.get("/declarations")
async def list_declarations(
    wanted: Annotated[DeclarationFilter, fastapi.Query()], ctx: Query
) -> list[DeclarationOut]:
    return await queries.declarations(ctx, wanted)


@router.post("/declarations/set")
async def set_declaration(body: DeclarationSet, ctx: Command) -> DeclarationOut:
    return await service.set_declaration(ctx, body)


@router.get("/runs")
async def list_runs(wanted: Annotated[RunFilter, fastapi.Query()], ctx: Query) -> list[RunOut]:
    return await queries.run_list(ctx, wanted)


@router.post("/runs/add", status_code=201)
async def create_run(body: RunCreate, ctx: Command) -> RunOut:
    return await service.create_run(ctx, body)


@router.get("/runs/{run_id:uuid}")
async def get_run(run_id: UUID, ctx: Query) -> RunDetailOut:
    return await queries.run_detail(ctx, run_id)


@router.post("/runs/{run_id:uuid}/delete", status_code=204)
async def delete_run(run_id: UUID, ctx: Command) -> None:
    await service.delete_run(ctx, run_id)


@router.post("/runs/{run_id:uuid}/adjustments/add", status_code=201)
async def add_adjustment(run_id: UUID, body: AdjustmentCreate, ctx: Command) -> AdjustmentOut:
    return await service.add_adjustment(ctx, run_id, body)


@router.post("/runs/{run_id:uuid}/adjustments/{adjustment_id:uuid}/remove", status_code=204)
async def remove_adjustment(run_id: UUID, adjustment_id: UUID, ctx: Command) -> None:
    await service.remove_adjustment(ctx, run_id, adjustment_id)


@router.post("/runs/{run_id:uuid}/approve")
async def approve_run(run_id: UUID, ctx: Command) -> RunOut:
    return await service.approve_run(ctx, run_id)


@router.post("/runs/{run_id:uuid}/publish")
async def publish_run(run_id: UUID, ctx: Command) -> RunOut:
    return await service.publish_run(ctx, run_id)


@router.get("/runs/{run_id:uuid}/payslips/{staff_id:uuid}")
async def get_payslip(run_id: UUID, staff_id: UUID, ctx: Query) -> PayslipOut:
    return await queries.payslip(ctx, run_id, staff_id)


@router.get("/runs/{run_id:uuid}/register")
async def get_register(run_id: UUID, ctx: Query) -> RegisterOut:
    return await queries.register(ctx, run_id)


@router.get(
    "/runs/{run_id:uuid}/register.csv",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
async def export_register(run_id: UUID, ctx: Query) -> Response:
    body = await queries.register_csv(ctx, run_id)
    return Response(
        body,
        media_type="text/csv",
        headers={"content-disposition": 'attachment; filename="payroll-register.csv"'},
    )


@router.get("/runs/{run_id:uuid}/cost")
async def get_cost(run_id: UUID, ctx: Query) -> CostOut:
    return await queries.cost(ctx, run_id)


@router.post("/runs/{run_id:uuid}/files/bank")
async def bank_file(run_id: UUID, ctx: Command) -> ExportOut:
    return await filing.bank_file(ctx, run_id)


@router.post("/runs/{run_id:uuid}/files/ecr")
async def ecr_file(run_id: UUID, ctx: Command) -> ExportOut:
    return await filing.ecr(ctx, run_id)


@router.post("/runs/{run_id:uuid}/files/esi")
async def esi_file(run_id: UUID, ctx: Command) -> ExportOut:
    return await filing.esi(ctx, run_id)


@router.post("/forms/138")
async def form_138(body: Form138Filter, ctx: Command) -> Form138Out:
    return await filing.form_138(ctx, body)


@router.get("/claims")
async def list_claims(
    wanted: Annotated[ClaimFilter, fastapi.Query()], ctx: Query
) -> list[ClaimOut]:
    return await queries.claim_list(ctx, wanted)


@router.post("/claims/{claim_id:uuid}/decide")
async def decide_claim(claim_id: UUID, body: ClaimDecisionCreate, ctx: Command) -> ClaimOut:
    return await service.decide_claim(ctx, claim_id, body)


@router.get("/settlements")
async def list_settlements(
    wanted: Annotated[Page, fastapi.Query()], ctx: Query
) -> list[SettlementOut]:
    return await queries.settlements(ctx, wanted)


@router.post("/settlements/preview")
async def preview_settlement(body: SettlementCreate, ctx: Query) -> SettlementOut:
    return await queries.settlement_preview(ctx, body)


@router.post("/settlements/add", status_code=201)
async def create_settlement(body: SettlementCreate, ctx: Command) -> SettlementOut:
    return await service.create_settlement(ctx, body)


@router.post("/settlements/{settlement_id:uuid}/discard", status_code=204)
async def discard_settlement(settlement_id: UUID, ctx: Command) -> None:
    await service.discard_settlement(ctx, settlement_id)


@router.post("/settlements/{settlement_id:uuid}/approve", status_code=204)
async def approve_settlement(settlement_id: UUID, ctx: Command) -> None:
    await service.approve_settlement(ctx, settlement_id)


@router.post("/settlements/{settlement_id:uuid}/pay", status_code=204)
async def pay_settlement(settlement_id: UUID, body: SettlementPay, ctx: Command) -> None:
    await service.pay_settlement(ctx, settlement_id, body)


@slips_router.get("")
async def my_payslips(ctx: Query) -> list[MyPayslipOut]:
    return await queries.my_payslips(ctx)


@slips_router.get("/claims")
async def my_claims(ctx: Query) -> list[ClaimOut]:
    return await queries.my_claims(ctx)


@slips_router.post("/claims/add", status_code=201)
async def file_claim(body: ClaimCreate, ctx: Command) -> ClaimOut:
    return await service.file_claim(ctx, body)


@slips_router.get("/{payslip_id:uuid}")
async def my_payslip(payslip_id: UUID, ctx: Query) -> PayslipOut:
    return await queries.my_payslip(ctx, payslip_id)
