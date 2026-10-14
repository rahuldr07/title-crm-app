from uuid import UUID

from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.modules.petty_cash import rules
from titlecrm.modules.petty_cash.loading import (
    box_or_404,
    count_out,
    held,
    today_in,
)
from titlecrm.modules.petty_cash.models import Box, Count, Entry
from titlecrm.modules.petty_cash.schemas import (
    BoxCreate,
    BoxUpdate,
    CountCreate,
    CountOut,
    EntryCreate,
)
from titlecrm.modules.staff import account_of_member, existing_members

NAME_TAKEN = "There is already a petty-cash box with that name."


async def _custodian(ctx: RequestContext, member: UUID) -> None:
    if not await existing_members(ctx, [member]):
        raise NotFound("petty_cash.custodian_not_found", "There is no such person here.")


async def _store(ctx: RequestContext, box: Box) -> None:
    nested = await ctx.db.begin_nested()
    try:
        ctx.db.add(box)
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        raise Conflict("petty_cash.name_taken", NAME_TAKEN) from error
    await nested.commit()


async def create_box(ctx: RequestContext, body: BoxCreate) -> UUID:
    ctx.require("petty_cash.manage")
    await ctx.set_command("petty_cash.create_box")
    await _custodian(ctx, body.custodian_staff_id)
    made = Box(tenant_id=ctx.tenant_id, **body.model_dump())
    await _store(ctx, made)
    return made.id


async def change_box(ctx: RequestContext, box_id: UUID, body: BoxUpdate) -> None:
    ctx.require("petty_cash.manage")
    await ctx.set_command("petty_cash.change_box")
    found = await box_or_404(ctx, box_id, lock=True)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if "custodian_staff_id" in changes:
        await _custodian(ctx, changes["custodian_staff_id"])
    nested = await ctx.db.begin_nested()
    try:
        for name, value in changes.items():
            setattr(found, name, value)
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        raise Conflict("petty_cash.name_taken", NAME_TAKEN) from error
    await nested.commit()


async def retire_box(ctx: RequestContext, box_id: UUID) -> None:
    ctx.require("petty_cash.manage")
    await ctx.set_command("petty_cash.retire_box")
    found = await box_or_404(ctx, box_id, lock=True)
    if await held(ctx, found.id) != 0:
        raise Conflict("petty_cash.not_empty", "Empty the box and count it before retiring it.")
    found.retired_at = ctx.now
    await ctx.db.flush()


async def record_entry(ctx: RequestContext, box_id: UUID, body: EntryCreate) -> UUID:
    ctx.require("petty_cash.record")
    await ctx.set_command("petty_cash.record_entry")
    found = await box_or_404(ctx, box_id, lock=True)
    if found.retired_at is not None:
        raise Conflict("petty_cash.retired", "This box is retired.")
    today = await today_in(ctx)
    day = body.occurred_on or today
    problem = rules.check_entry(
        rules.Posting(body.kind, body.amount, day),
        rules.Box(await held(ctx, found.id), found.entry_limit, today),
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
    return made.id


async def record_count(ctx: RequestContext, box_id: UUID, body: CountCreate) -> CountOut:
    ctx.require("petty_cash.count")
    await ctx.set_command("petty_cash.record_count")
    found = await box_or_404(ctx, box_id, lock=True)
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
    return count_out(made, reveal="petty_cash.view" in ctx.capabilities)
