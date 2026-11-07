from uuid import UUID

from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound, refused
from titlecrm.modules.petty_cash import rules
from titlecrm.modules.petty_cash.loading import (
    box_or_404,
    box_outs,
    count_out,
    counter_names,
    entries_of,
    held,
    ledger_row,
    line_of,
    today_in,
)
from titlecrm.modules.petty_cash.models import Box, Count, Entry
from titlecrm.modules.petty_cash.schemas import (
    BoxCreate,
    BoxOut,
    BoxUpdate,
    CountCreate,
    CountOut,
    EntryCreate,
    LedgerRowOut,
)
from titlecrm.modules.staff import account_of_member, existing_members

NAME_TAKEN = "There is already a petty-cash box with that name."
NAME_INDEX = "uq_petty_boxes_tenant_id_lower_name"


def _constraint(error: IntegrityError) -> str | None:
    return getattr(getattr(error.orig, "diag", None), "constraint_name", None)


async def _custodian(ctx: RequestContext, member: UUID) -> None:
    if not await existing_members(ctx, [member]):
        raise NotFound("petty_cash.custodian_not_found", "There is no such person here.")
    if await account_of_member(ctx, member) is None:
        raise Invalid(
            "petty_cash.custodian_no_account", "The person who looks after a box needs a login."
        )


async def _store(ctx: RequestContext, box: Box) -> None:
    nested = await ctx.db.begin_nested()
    try:
        ctx.db.add(box)
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        if _constraint(error) != NAME_INDEX:
            raise
        raise Conflict("petty_cash.name_taken", NAME_TAKEN) from error
    await nested.commit()


async def create_box(ctx: RequestContext, body: BoxCreate) -> BoxOut:
    ctx.require("petty_cash.manage")
    await ctx.set_command("petty_cash.create_box")
    await _custodian(ctx, body.custodian_staff_id)
    made = Box(tenant_id=ctx.tenant_id, **body.model_dump())
    await _store(ctx, made)
    [shown] = await box_outs(ctx, [made])
    return shown


async def change_box(ctx: RequestContext, box_id: UUID, body: BoxUpdate) -> BoxOut:
    ctx.require("petty_cash.manage")
    await ctx.set_command("petty_cash.change_box")
    found = await box_or_404(ctx, box_id, lock=True)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if changes.get("custodian_staff_id", found.custodian_staff_id) != found.custodian_staff_id:
        await _custodian(ctx, changes["custodian_staff_id"])
        shown = (await box_outs(ctx, [found]))[0]
        problem = rules.check_custodian_change(
            shown.count_due and bool(await entries_of(ctx, found.id))
        )
        if problem is not None:
            raise refused(problem)
    nested = await ctx.db.begin_nested()
    try:
        for name, value in changes.items():
            setattr(found, name, value)
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        if _constraint(error) != NAME_INDEX:
            raise
        raise Conflict("petty_cash.name_taken", NAME_TAKEN) from error
    await nested.commit()
    [shown] = await box_outs(ctx, [found])
    return shown


async def retire_box(ctx: RequestContext, box_id: UUID) -> None:
    ctx.require("petty_cash.manage")
    await ctx.set_command("petty_cash.retire_box")
    found = await box_or_404(ctx, box_id, lock=True)
    if await held(ctx, found.id) != 0:
        raise Conflict("petty_cash.not_empty", "Empty the box and count it before retiring it.")
    found.retired_at = ctx.now
    await ctx.db.flush()


async def record_entry(ctx: RequestContext, box_id: UUID, body: EntryCreate) -> LedgerRowOut:
    ctx.require("petty_cash.record")
    await ctx.set_command("petty_cash.record_entry")
    found = await box_or_404(ctx, box_id, lock=True)
    if found.retired_at is not None:
        raise Conflict("petty_cash.retired", "This box is retired.")
    today = await today_in(ctx)
    day = body.occurred_on or today
    lines = [line_of(e) for e in await entries_of(ctx, found.id)]
    problem = rules.check_entry(
        rules.Posting(body.kind, body.amount, day),
        rules.Box(
            await held(ctx, found.id),
            found.entry_limit,
            today,
            found.float_amount,
            tuple(lines),
        ),
    )
    if problem is not None:
        raise refused(problem)
    voucher = found.next_voucher
    found.next_voucher = voucher + 1
    made = Entry(
        tenant_id=ctx.tenant_id,
        box_id=found.id,
        voucher=voucher,
        kind=body.kind,
        what=body.what,
        party=body.party,
        amount=body.amount,
        occurred_on=day,
        receipt=body.receipt,
        recorded_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    placed = next(x for x in rules.ledger([*lines, line_of(made)]) if x.line.voucher == voucher)
    return ledger_row(made, placed.before, placed.after)


async def record_count(ctx: RequestContext, box_id: UUID, body: CountCreate) -> CountOut:
    ctx.require("petty_cash.count")
    await ctx.set_command("petty_cash.record_count")
    found = await box_or_404(ctx, box_id, lock=True)
    if found.retired_at is not None:
        raise Conflict("petty_cash.retired", "This box is retired.")
    problem = rules.check_counter(
        ctx.user_id or UUID(int=0), await account_of_member(ctx, found.custodian_staff_id)
    )
    if problem is not None:
        raise refused(problem)
    expected = await held(ctx, found.id)
    made = Count(
        tenant_id=ctx.tenant_id,
        box_id=found.id,
        counted=body.counted,
        expected=expected,
        variance=body.counted - expected,
        counted_by_id=ctx.user_id,
        note=body.note,
        counted_at=ctx.now,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return count_out(
        made,
        "petty_cash.view" in ctx.capabilities,
        await counter_names(ctx, [made.counted_by_id]),
    )
