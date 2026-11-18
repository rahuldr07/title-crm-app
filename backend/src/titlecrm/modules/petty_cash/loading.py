from collections.abc import Collection, Sequence
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import case, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.database import get_or_404
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
from titlecrm.core.money import ZERO
from titlecrm.modules.company import staff_zone
from titlecrm.modules.petty_cash import rules
from titlecrm.modules.petty_cash.models import Box, Count, Entry
from titlecrm.modules.petty_cash.schemas import BoxOut, CountOut, LedgerRowOut
from titlecrm.modules.staff import colleagues, names_of_accounts

SIGNED = case((Entry.kind == rules.EntryKind.CREDIT, Entry.amount), else_=-Entry.amount)


async def today_in(ctx: RequestContext) -> date:
    return local_date(ctx.now, zone(await staff_zone(ctx)))


async def box_or_404(ctx: RequestContext, box_id: UUID, lock: bool = False) -> Box:
    missing = NotFound("petty_cash.not_found", "There is no such petty-cash box.")
    return await get_or_404(ctx, Box, box_id, missing, lock=lock)


def line_of(row: Entry) -> rules.Line:
    return rules.Line(row.voucher, row.kind, row.amount, row.occurred_on, row.receipt)


async def entries_of(ctx: RequestContext, box_id: UUID) -> list[Entry]:
    rows = await ctx.db.scalars(
        select(Entry).where(Entry.box_id == box_id).order_by(Entry.occurred_on, Entry.voucher)
    )
    return list(rows)


async def held(ctx: RequestContext, box_id: UUID) -> Decimal:
    found = await ctx.db.scalar(
        select(func.coalesce(func.sum(SIGNED), 0)).where(Entry.box_id == box_id)
    )
    return Decimal(found or 0)


async def last_count(ctx: RequestContext, box_id: UUID) -> Count | None:
    return await ctx.db.scalar(
        select(Count).where(Count.box_id == box_id).order_by(Count.counted_at.desc()).limit(1)
    )


async def counter_names(ctx: RequestContext, accounts: Collection[UUID | None]) -> dict[UUID, str]:
    wanted = {a for a in accounts if a is not None}
    return await names_of_accounts(ctx, wanted) if wanted else {}


async def box_outs(ctx: RequestContext, boxes: Sequence[Box]) -> list[BoxOut]:
    zone_ = zone(await staff_zone(ctx))
    today = local_date(ctx.now, zone_)
    ids = [box.id for box in boxes]
    names = {
        c.id: c.full_name for c in await colleagues(ctx, {b.custodian_staff_id for b in boxes})
    }
    lasts = {
        c.box_id: c
        for c in await ctx.db.scalars(
            select(Count)
            .where(Count.box_id.in_(ids))
            .order_by(Count.box_id, Count.counted_at.desc())
            .distinct(Count.box_id)
        )
    }
    counters = await counter_names(ctx, [c.counted_by_id for c in lasts.values()])
    unvouched = (Entry.kind == rules.EntryKind.DEBIT) & ~Entry.receipt
    figures = {
        box_id: (Decimal(total), missing)
        for box_id, total, missing in (
            await ctx.db.execute(
                select(Entry.box_id, func.sum(SIGNED), func.count().filter(unvouched))
                .where(Entry.box_id.in_(ids))
                .group_by(Entry.box_id)
            )
        ).tuples()
    }
    shown: list[BoxOut] = []
    for box in boxes:
        balance, missing = figures.get(box.id, (ZERO, 0))
        last = lasts.get(box.id)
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
                balance=balance,
                last_counted_on=counted_on,
                last_counted_by_name=(
                    counters.get(last.counted_by_id) if last and last.counted_by_id else None
                ),
                count_due=rules.count_due(counted_on, today, box.count_every_days),
                unvouched=missing,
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
