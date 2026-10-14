from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.petty_cash import rules
from titlecrm.modules.petty_cash.loading import (
    box_or_404,
    box_outs,
    count_out,
    entries_of,
    line_of,
)
from titlecrm.modules.petty_cash.models import Box, Count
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
    rows = await entries_of(ctx, box_id)
    by_voucher = {r.voucher: r for r in rows}
    shown: list[LedgerRowOut] = []
    for item in rules.ledger([line_of(r) for r in rows]):
        if wanted.first is not None and item.line.occurred_on < wanted.first:
            continue
        if wanted.last is not None and item.line.occurred_on > wanted.last:
            continue
        row = by_voucher[item.line.voucher]
        shown.append(
            LedgerRowOut(
                id=row.id,
                voucher=row.voucher,
                kind=row.kind,
                what=row.what,
                party=row.party,
                amount=row.amount,
                occurred_on=row.occurred_on,
                receipt=row.receipt,
                balance_before=item.before,
                balance_after=item.after,
                recorded_by_id=row.recorded_by_id,
            )
        )
    return shown


async def counts(ctx: RequestContext, box_id: UUID) -> list[CountOut]:
    ctx.require("petty_cash.view")
    await box_or_404(ctx, box_id)
    rows = await ctx.db.scalars(
        select(Count).where(Count.box_id == box_id).order_by(Count.counted_at.desc(), Count.id)
    )
    return [count_out(r, reveal=True) for r in rows]
