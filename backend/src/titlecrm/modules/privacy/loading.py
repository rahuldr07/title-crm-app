from typing import Any
from uuid import UUID

from sqlalchemy import or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound, Unauthorized
from titlecrm.modules.attendance import export_person as attendance_export
from titlecrm.modules.audit import export_activity
from titlecrm.modules.auth import export_account
from titlecrm.modules.orders import export_person as orders_export
from titlecrm.modules.privacy import rules
from titlecrm.modules.privacy.models import Attachment, DataRequest, RetentionSetting
from titlecrm.modules.privacy.rules import Kind
from titlecrm.modules.privacy.schemas import ExportOut, RequestOut, RetentionOut
from titlecrm.modules.staff import colleagues
from titlecrm.modules.staff import export_person as staff_export

MISSING = "There is no such request."
SEALED_VIEW = "people.pay.view"


def sees_all(ctx: RequestContext) -> bool:
    return "privacy.requests.manage" in ctx.capabilities and ctx.impersonation is None


def mine(ctx: RequestContext) -> Any:
    return or_(
        DataRequest.requested_by_id == ctx.user_id, DataRequest.subject_account_id == ctx.user_id
    )


async def find(ctx: RequestContext, request_id: UUID, *, lock: bool = False) -> DataRequest:
    query = select(DataRequest).where(DataRequest.id == request_id)
    if not sees_all(ctx):
        query = query.where(mine(ctx))
    if lock:
        query = query.with_for_update()
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("privacy.not_found", MISSING)
    return found


async def present(ctx: RequestContext, rows: list[DataRequest]) -> list[RequestOut]:
    members = {row.subject_staff_member_id for row in rows if row.subject_staff_member_id}
    names = (
        {person.id: person.full_name for person in await colleagues(ctx, members)}
        if members
        else {}
    )
    return [
        RequestOut(
            id=row.id,
            kind=row.kind,
            status=row.status,
            subject_account_id=row.subject_account_id,
            subject_staff_member_id=row.subject_staff_member_id,
            subject_name=names.get(row.subject_staff_member_id)
            if row.subject_staff_member_id
            else None,
            requested_by_id=row.requested_by_id,
            filed_at=row.filed_at,
            note=row.note,
            changes=row.changes,
            decided_by_id=row.decided_by_id,
            decided_at=row.decided_at,
            decision_note=row.decision_note,
            result=row.result,
        )
        for row in rows
    ]


def may_reveal(ctx: RequestContext) -> bool:
    if SEALED_VIEW not in ctx.capabilities or ctx.impersonation is not None:
        return False
    try:
        ctx.require_step_up()
    except Unauthorized:
        return False
    return True


async def build_export(ctx: RequestContext, row: DataRequest, *, reveal: bool) -> ExportOut:
    sections: dict[str, Any] = {}
    if row.subject_account_id is not None:
        sections["account"] = await export_account(ctx, row.subject_account_id)
        sections["activity"] = await export_activity(ctx, row.subject_account_id)
        sections["quality"] = await orders_export(ctx, row.subject_account_id)
        if (
            row.subject_account_id == row.requested_by_id == ctx.user_id
            and ctx.impersonation is None
        ):
            chat = await ctx.db.scalar(
                select(Attachment.body).where(
                    Attachment.request_id == row.id, Attachment.section == "chat"
                )
            )
            if chat is not None:
                sections["chat"] = chat
    if row.subject_staff_member_id is not None:
        sections["staff"] = await staff_export(ctx, row.subject_staff_member_id, reveal)
        sections["attendance"] = await attendance_export(ctx, row.subject_staff_member_id)
    cut = [
        f"{name}.{part}" for name, body in sections.items() for part in body.pop("truncated", [])
    ]
    return ExportOut(
        request_id=row.id,
        generated_at=ctx.now,
        sealed_values_included=reveal,
        truncated=cut,
        sections=sections,
    )


async def retention_rows(ctx: RequestContext) -> list[RetentionOut]:
    chosen = {row.kind: row.keep_days for row in await ctx.db.scalars(select(RetentionSetting))}
    return [
        RetentionOut(
            kind=kind,
            keep_days=rules.keep_days(kind, chosen.get(kind)),
            minimum_days=rules.POLICIES[kind].minimum_days,
            default_days=rules.POLICIES[kind].default_days,
            customised=kind in chosen,
            enforced=kind in rules.ENFORCED,
        )
        for kind in Kind
    ]
