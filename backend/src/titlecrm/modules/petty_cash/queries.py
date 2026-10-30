from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.orm import aliased

from titlecrm.core.context import RequestContext
from titlecrm.core.orm import paged
from titlecrm.core.schemas import Page
from titlecrm.modules.petty_cash import rules
from titlecrm.modules.petty_cash.loading import (
    box_or_404,
    box_outs,
    count_out,
)
from titlecrm.modules.petty_cash.models import Box, Count, Entry
from titlecrm.modules.petty_cash.schemas import BoxOut, CountOut, LedgerFilter, LedgerRowOut


async def boxes(ctx: RequestContext) -> list[BoxOut]:
    ctx.require("petty_cash.view")
    rows = await ctx.db.scalars(select(Box).order_by(Box.name, Box.id))
    return await box_outs(ctx, list(rows))


async def box(ctx: RequestContext, box_id: UUID) -> BoxOut:
    ctx.require("petty_cash.view")
    [shown] = await box_outs(ctx, [await box_or_404(ctx, box_id)])
    return shown


async def ledger(ctx: RequestContext, box_id: UUID, wanted: LedgerFilter) -> list[LedgerRowOut]:
    ctx.require("petty_cash.view")
    await box_or_404(ctx, box_id)
    signed = case((Entry.kind == rules.EntryKind.CREDIT, Entry.amount), else_=-Entry.amount)
    after = func.sum(signed).over(order_by=(Entry.occurred_on, Entry.voucher))
    lines = (
        select(Entry, (after - signed).label("before"), after.label("after"))
        .where(Entry.box_id == box_id)
        .subquery()
    )
    row = aliased(Entry, lines)
    query = select(row, lines.c.before, lines.c.after)
    if wanted.first is not None:
        query = query.where(row.occurred_on >= wanted.first)
    if wanted.last is not None:
        query = query.where(row.occurred_on <= wanted.last)
    found = await ctx.db.execute(
        paged(query, row.occurred_on, row.voucher, wanted.cursor, wanted.limit)
    )
    return [
        LedgerRowOut(
            id=r.id,
            voucher=r.voucher,
            kind=r.kind,
            what=r.what,
            party=r.party,
            amount=r.amount,
            occurred_on=r.occurred_on,
            receipt=r.receipt,
            balance_before=before,
            balance_after=after,
            recorded_by_id=r.recorded_by_id,
        )
        for r, before, after in found.tuples()
    ]


async def counts(ctx: RequestContext, box_id: UUID, wanted: Page) -> list[CountOut]:
    ctx.require("petty_cash.view")
    await box_or_404(ctx, box_id)
    query = select(Count).where(Count.box_id == box_id)
    rows = await ctx.db.scalars(
        paged(query, Count.counted_at, Count.id, wanted.cursor, wanted.limit)
    )
    return [count_out(r, reveal=True) for r in rows]
