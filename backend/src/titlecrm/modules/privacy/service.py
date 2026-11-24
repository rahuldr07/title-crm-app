from uuid import UUID, uuid7

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.database import conflicts
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, refused
from titlecrm.core.jobs import defer
from titlecrm.core.security import record
from titlecrm.modules.auth import account_statuses, anonymise_account, rename_account
from titlecrm.modules.company import staff_zone
from titlecrm.modules.privacy import rules
from titlecrm.modules.privacy.loading import (
    build_export,
    find,
    may_reveal,
    present,
    retention_rows,
    sees_all,
)
from titlecrm.modules.privacy.models import Attachment, DataRequest, RetentionSetting
from titlecrm.modules.privacy.rules import Decision, RequestKind, RequestStatus
from titlecrm.modules.privacy.schemas import (
    ExportOut,
    ProcessCreate,
    ProcessOut,
    RequestCreate,
    RequestOut,
    RetentionOut,
    RetentionUpdate,
)
from titlecrm.modules.staff import (
    account_of_member,
    correct_person,
    erase_contact_details,
    erase_employment_record,
    member_facts,
    member_of_account,
)

RUN_JOB = "privacy.run_retention"
CHAT_JOB = "privacy.include_chat"
ALREADY_OPEN = Conflict("privacy.already_open", "There is already an open request of that kind.")


async def change_retention(ctx: RequestContext, body: RetentionUpdate) -> list[RetentionOut]:
    ctx.require("privacy.requests.manage")
    await ctx.set_command("privacy.retention_change")
    refusal = rules.keep_refusal(body.kind, body.keep_days)
    if refusal is not None:
        raise refused(refusal)
    await ctx.db.execute(
        insert(RetentionSetting)
        .values(id=uuid7(), tenant_id=ctx.tenant_id, kind=body.kind, keep_days=body.keep_days)
        .on_conflict_do_update(
            index_elements=["tenant_id", "kind"], set_={"keep_days": body.keep_days}
        )
    )
    return await retention_rows(ctx)


async def run_retention_now(ctx: RequestContext) -> None:
    ctx.require("privacy.requests.manage")
    await ctx.set_command("privacy.retention_run_now")
    await defer(ctx, RUN_JOB, queueing_lock=f"{RUN_JOB}:{ctx.tenant_id}")


async def _resolve_subject(
    ctx: RequestContext, body: RequestCreate
) -> tuple[UUID | None, UUID | None]:
    account, member = body.subject_account_id, body.subject_staff_member_id
    if not sees_all(ctx):
        own = ctx.user_id
        if own is None or account not in (None, own):
            raise Forbidden(
                "privacy.only_your_own", "You can file requests about your own data only."
            )
        account = own
        mine = await member_of_account(ctx, own)
        if member not in (None, mine):
            raise Forbidden(
                "privacy.only_your_own", "You can file requests about your own data only."
            )
        member = mine
    if account is None and member is None:
        account = ctx.user_id
        member = None if account is None else await member_of_account(ctx, account)
    if member is not None and await member_facts(ctx, member) is None:
        raise NotFound("staff.not_found", "There is no such person here.")
    if member is not None and account is None:
        account = await account_of_member(ctx, member)
    if account is not None:
        if account not in await account_statuses(ctx, [account]):
            raise NotFound("privacy.subject_not_found", "There is no such sign-in account here.")
        linked = await member_of_account(ctx, account)
        if member is None:
            member = linked
        elif member != linked:
            raise Invalid(
                "privacy.subject_mismatch",
                "That person does not belong to that sign-in account.",
                fields={"subject_staff_member_id": "Does not match the account."},
            )
    return account, member


async def file_request(ctx: RequestContext, body: RequestCreate) -> RequestOut:
    ctx.require("privacy.request")
    await ctx.set_command("privacy.file")
    changes = (
        None if not body.changes else {field.value: value for field, value in body.changes.items()}
    )
    refusal = rules.request_refusal(body.kind, changes)
    if refusal is not None:
        raise refused(refusal)
    if ctx.user_id is None:
        raise Forbidden("privacy.only_people", "Only a signed-in person can file a request.")
    account, member = await _resolve_subject(ctx, body)
    made = DataRequest(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        kind=body.kind,
        status=RequestStatus.OPEN,
        subject_account_id=account,
        subject_staff_member_id=member,
        requested_by_id=ctx.user_id,
        filed_at=ctx.now,
        note=body.note,
        changes=changes,
    )
    async with conflicts(ctx, {"uq_data_requests_open_subject": ALREADY_OPEN}):
        ctx.db.add(made)
    await record(ctx, "privacy.request_filed", ctx.user_id, {"request": str(made.id)})
    return (await present(ctx, [made]))[0]


async def cancel_request(ctx: RequestContext, request_id: UUID) -> RequestOut:
    ctx.require("privacy.request")
    await ctx.set_command("privacy.cancel")
    found = await find(ctx, request_id, lock=True)
    if found.status is not RequestStatus.OPEN:
        raise Conflict("privacy.not_open", "That request has already been dealt with.")
    if not sees_all(ctx) and found.requested_by_id != ctx.user_id:
        raise Forbidden("privacy.only_your_own", "Only the person who filed it can withdraw it.")
    found.status = RequestStatus.CANCELLED
    await ctx.db.flush()
    await record(ctx, "privacy.request_cancelled", ctx.user_id, {"request": str(found.id)})
    return (await present(ctx, [found]))[0]


async def process_request(ctx: RequestContext, request_id: UUID, body: ProcessCreate) -> ProcessOut:
    ctx.require("privacy.requests.manage")
    await ctx.set_command("privacy.process", body.note)
    found = await find(ctx, request_id, lock=True)
    if found.status is not RequestStatus.OPEN:
        raise Conflict("privacy.not_open", "That request has already been dealt with.")
    if ctx.user_id is None:
        raise Forbidden("privacy.only_people", "Only a signed-in person can process a request.")
    refusal = rules.processor_refusal(found.kind, ctx.user_id, found.subject_account_id)
    if refusal is not None:
        raise refused(refusal)
    exported: ExportOut | None = None
    if body.decision is Decision.REFUSE:
        if body.note is None:
            raise Invalid(
                "privacy.reason_needed",
                "Say why the request is refused.",
                fields={"note": "Required."},
            )
        found.status = RequestStatus.REFUSED
        found.result = {"refused": True}
    elif found.kind is RequestKind.ACCESS:
        reveal = may_reveal(ctx)
        exported = await build_export(ctx, found, reveal=reveal)
        found.status = RequestStatus.COMPLETED
        found.result = {
            "sections": sorted(exported.sections),
            "sealed_values_included": exported.sealed_values_included,
        }
        await record(
            ctx,
            "privacy.exported",
            found.subject_account_id,
            {"request": str(found.id), "sealed": reveal},
        )
        if found.subject_account_id == found.requested_by_id:
            await defer(ctx, CHAT_JOB, request_id=found.id)
    elif found.kind is RequestKind.CORRECTION:
        await _correct(ctx, found)
    else:
        await _erase(ctx, found)
    found.decided_by_id = ctx.user_id
    found.decided_at = ctx.now
    found.decision_note = body.note
    await ctx.db.flush()
    await record(
        ctx,
        f"privacy.request_{found.status.value}",
        found.subject_account_id,
        {"request": str(found.id), "kind": found.kind.value},
    )
    return ProcessOut(request=(await present(ctx, [found]))[0], export=exported)


async def _correct(ctx: RequestContext, found: DataRequest) -> None:
    changes: dict[str, str | None] = dict(found.changes or {})
    applied: list[str] = []
    if found.subject_staff_member_id is not None:
        applied = await correct_person(ctx, found.subject_staff_member_id, changes)
    elif set(changes) != {"full_name"}:
        raise Invalid(
            "privacy.no_staff_record",
            "This person has no staff record, so only their name can be corrected.",
        )
    new_name = changes.get("full_name")
    if new_name is not None and found.subject_account_id is not None:
        await rename_account(ctx, found.subject_account_id, " ".join(new_name.split()))
        applied = sorted({*applied, "full_name"})
    found.status = RequestStatus.COMPLETED
    found.result = {"corrected": applied}


async def _erase(ctx: RequestContext, found: DataRequest) -> None:
    facts = await _facts(ctx, found)
    plan = rules.plan_erasure(facts, local_date(ctx.now, zone(await staff_zone(ctx))))
    member, account = found.subject_staff_member_id, found.subject_account_id
    if member is not None and rules.CONTACT_DETAILS in plan.anonymise:
        await erase_contact_details(ctx, member)
    if member is not None and rules.EMPLOYMENT_RECORD in plan.anonymise:
        await erase_employment_record(ctx, member, rules.PAY_RECORDS in plan.anonymise)
    if account is not None and rules.SIGN_IN_ACCOUNT in plan.anonymise:
        await anonymise_account(ctx, account)
    if account is not None and rules.CHAT_MESSAGES in plan.anonymise:
        await defer(ctx, CHAT_JOB, request_id=found.id)
        await ctx.db.execute(
            delete(Attachment).where(
                Attachment.request_id.in_(
                    select(DataRequest.id).where(DataRequest.subject_account_id == account)
                )
            )
        )
    kept = [
        {
            "part": item.part,
            "reason": item.reason,
            "until": item.until.isoformat() if item.until else None,
        }
        for item in plan.kept
    ]
    done = bool(plan.anonymise)
    found.status = RequestStatus.COMPLETED if done else RequestStatus.REFUSED
    found.result = {"anonymised": list(plan.anonymise), "kept": kept}


async def _facts(ctx: RequestContext, found: DataRequest) -> rules.ErasureFacts:
    member = found.subject_staff_member_id
    staff = None if member is None else await member_facts(ctx, member)
    account = found.subject_account_id
    status = None if account is None else (await account_statuses(ctx, [account])).get(account)
    return rules.ErasureFacts(
        has_staff=staff is not None,
        employment_status=None if staff is None else staff[0],
        left_on=None if staff is None else staff[1],
        has_pay=staff is not None and staff[2],
        has_account=status is not None,
        account_active=status is not None and status != "disabled",
    )
