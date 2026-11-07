from collections.abc import Collection, Sequence
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
from titlecrm.modules.company import staff_zone
from titlecrm.modules.petty_cash import rules
from titlecrm.modules.petty_cash.models import Box, Count, Entry
from titlecrm.modules.petty_cash.schemas import BoxOut, CountOut, LedgerRowOut
from titlecrm.modules.staff import colleagues, member_of_account


async def today_in(ctx: RequestContext) -> date:
    return local_date(ctx.now, zone(await staff_zone(ctx)))


async def box_or_404(ctx: RequestContext, box_id: UUID, lock: bool = False) -> Box:
    query = select(Box).where(Box.id == box_id)
    if lock:
        query = query.with_for_update()
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("petty_cash.not_found", "There is no such petty-cash box.")
    return found


def line_of(row: Entry) -> rules.Line:
    return rules.Line(row.voucher, row.kind, row.amount, row.occurred_on, row.receipt)


async def entries_of(ctx: RequestContext, box_id: UUID) -> list[Entry]:
    rows = await ctx.db.scalars(
        select(Entry).where(Entry.box_id == box_id).order_by(Entry.occurred_on, Entry.voucher)
    )
    return list(rows)


async def held(ctx: RequestContext, box_id: UUID) -> Decimal:
    rows = await ctx.db.execute(
        select(Entry.kind, func.coalesce(func.sum(Entry.amount), 0))
        .where(Entry.box_id == box_id)
        .group_by(Entry.kind)
    )
    totals = dict(rows.tuples().all())
    return Decimal(totals.get(rules.EntryKind.CREDIT, 0)) - Decimal(
        totals.get(rules.EntryKind.DEBIT, 0)
    )


async def last_count(ctx: RequestContext, box_id: UUID) -> Count | None:
    return await ctx.db.scalar(
        select(Count).where(Count.box_id == box_id).order_by(Count.counted_at.desc()).limit(1)
    )


async def counter_names(ctx: RequestContext, accounts: Collection[UUID | None]) -> dict[UUID, str]:
    members: dict[UUID, UUID] = {}
    for account in {a for a in accounts if a is not None}:
        member = await member_of_account(ctx, account)
        if member is not None:
            members[account] = member
    if not members:
        return {}
    names = {c.id: c.full_name for c in await colleagues(ctx, set(members.values()))}
    return {account: names[member] for account, member in members.items() if member in names}


async def box_outs(ctx: RequestContext, boxes: Sequence[Box]) -> list[BoxOut]:
    today = await today_in(ctx)
    zone_ = zone(await staff_zone(ctx))
    names = {
        c.id: c.full_name for c in await colleagues(ctx, {b.custodian_staff_id for b in boxes})
    }
    lasts = {box.id: await last_count(ctx, box.id) for box in boxes}
    counters = await counter_names(ctx, [c.counted_by_id for c in lasts.values() if c])
    shown: list[BoxOut] = []
    for box in boxes:
        lines = [line_of(e) for e in await entries_of(ctx, box.id)]
        last = lasts[box.id]
        counted_on = local_date(last.counted_at, zone_) if last else None
        shown.append(
            BoxOut(
                id=box.id,
                name=box.name,
                custodian_staff_id=box.custodian_staff_id,
                custodian_name=names.get(box.custodian_staff_id, ""),
                float_amount=box.float_amount,
                entry_limit=box.entry_limit,
                count_every_days=box.count_every_days,
                balance=rules.balance(lines),
                last_counted_on=counted_on,
                last_counted_by_name=(
                    counters.get(last.counted_by_id) if last and last.counted_by_id else None
                ),
                count_due=rules.count_due(counted_on, today, box.count_every_days),
                unvouched=len(rules.unvouched(lines)),
                retired=box.retired_at is not None,
            )
        )
    return shown


def ledger_row(row: Entry, before: Decimal, after: Decimal) -> LedgerRowOut:
    return LedgerRowOut(
        id=row.id,
        voucher=row.voucher,
        kind=row.kind,
        what=row.what,
        party=row.party,
        amount=row.amount,
        occurred_on=row.occurred_on,
        receipt=row.receipt,
        balance_before=before,
        balance_after=after,
        recorded_by_id=row.recorded_by_id,
    )


def count_out(row: Count, reveal: bool, names: dict[UUID, str]) -> CountOut:
    return CountOut(
        id=row.id,
        box_id=row.box_id,
        counted=row.counted,
        counted_at=row.counted_at,
        counted_by_id=row.counted_by_id,
        counted_by_name=names.get(row.counted_by_id) if row.counted_by_id else None,
        note=row.note,
        expected=row.expected if reveal else None,
        variance=row.variance if reveal else None,
    )
