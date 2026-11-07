from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.schemas import Page
from titlecrm.modules.staff import queries, service
from titlecrm.modules.staff.schemas import (
    ChecklistOut,
    CtcEntryOut,
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    EventOut,
    ImportCreate,
    ImportReportOut,
    InviteStaffCreate,
    LeaveCreate,
    NoticeCreate,
    PayOut,
    PayUpdate,
    RevealCreate,
    RevealOut,
    RoleAssign,
    StaffCreate,
    StaffFilter,
    StaffInvitedOut,
    StaffOut,
    StaffUpdate,
)

router = APIRouter(prefix="/api/staff", tags=["staff"])
departments_router = APIRouter(prefix="/api/departments", tags=["staff"])


@router.get("")
async def list_staff(wanted: Annotated[StaffFilter, fastapi.Query()], ctx: Query) -> list[StaffOut]:
    return await queries.staff(ctx, wanted)


@router.post("/add", status_code=201)
async def create_staff(body: StaffCreate, ctx: Command) -> StaffOut:
    return await service.create_staff(ctx, body)


@router.post("/import")
async def import_staff(body: ImportCreate, ctx: Command) -> ImportReportOut:
    return await service.import_staff(ctx, body)


@router.get("/{staff_id:uuid}")
async def get_staff(staff_id: UUID, ctx: Query) -> StaffOut:
    return await queries.person(ctx, staff_id)


@router.get("/{staff_id:uuid}/history")
async def staff_history(
    staff_id: UUID, wanted: Annotated[Page, fastapi.Query()], ctx: Query
) -> list[EventOut]:
    return await queries.history(ctx, staff_id, wanted)


@router.post("/{staff_id:uuid}/change")
async def change_staff(staff_id: UUID, body: StaffUpdate, ctx: Command) -> StaffOut:
    return await service.change_staff(ctx, staff_id, body)


@router.post("/{staff_id:uuid}/invite")
async def invite_staff(staff_id: UUID, body: InviteStaffCreate, ctx: Command) -> StaffInvitedOut:
    return await service.invite_staff(ctx, staff_id, body)


@router.post("/{staff_id:uuid}/role")
async def assign_role(staff_id: UUID, body: RoleAssign, ctx: Command) -> StaffOut:
    return await service.assign_role(ctx, staff_id, body)


@router.post("/{staff_id:uuid}/notice")
async def put_on_notice(staff_id: UUID, body: NoticeCreate, ctx: Command) -> StaffOut:
    return await service.put_on_notice(ctx, staff_id, body)


@router.post("/{staff_id:uuid}/leave")
async def record_leaving(staff_id: UUID, body: LeaveCreate, ctx: Command) -> StaffOut:
    return await service.record_leaving(ctx, staff_id, body)


@router.post("/{staff_id:uuid}/reactivate")
async def reactivate(staff_id: UUID, ctx: Command) -> StaffOut:
    return await service.reactivate(ctx, staff_id)


@router.get("/{staff_id:uuid}/checklist")
async def get_checklist(staff_id: UUID, ctx: Query) -> ChecklistOut:
    return await queries.checklist(ctx, staff_id)


@router.get("/{staff_id:uuid}/pay")
async def get_pay(staff_id: UUID, ctx: Query) -> PayOut:
    return await queries.pay(ctx, staff_id)


@router.get("/{staff_id:uuid}/pay/history")
async def get_pay_history(staff_id: UUID, ctx: Query) -> list[CtcEntryOut]:
    return await queries.pay_history(ctx, staff_id)


@router.post("/{staff_id:uuid}/pay/set")
async def set_pay(staff_id: UUID, body: PayUpdate, ctx: Command) -> PayOut | None:
    return await service.set_pay(ctx, staff_id, body)


@router.post("/{staff_id:uuid}/pay/reveal")
async def reveal_pay(staff_id: UUID, body: RevealCreate, ctx: Command) -> RevealOut:
    return await service.reveal_pay(ctx, staff_id, body)


@departments_router.get("")
async def list_departments(ctx: Query) -> list[DepartmentOut]:
    return await queries.departments(ctx)


@departments_router.post("/add", status_code=201)
async def create_department(body: DepartmentCreate, ctx: Command) -> DepartmentOut:
    return await service.create_department(ctx, body)


@departments_router.get("/{department_id:uuid}")
async def get_department(department_id: UUID, ctx: Query) -> DepartmentOut:
    return await queries.department(ctx, department_id)


@departments_router.post("/{department_id:uuid}/change")
async def change_department(
    department_id: UUID, body: DepartmentUpdate, ctx: Command
) -> DepartmentOut:
    return await service.change_department(ctx, department_id, body)


@departments_router.post("/{department_id:uuid}/remove", status_code=204)
async def remove_department(department_id: UUID, ctx: Command) -> None:
    await service.remove_department(ctx, department_id)
