from datetime import date, datetime
from uuid import UUID

from titlecrm.core.database import lock_assignment
from titlecrm.core.jobs import Work, task
from titlecrm.modules.orders import placement, rules
from titlecrm.modules.orders.work import stop_work_of


@task("orders.replace_unavailable_staff", attempts=3)
async def replace_unavailable_staff(
    work: Work,
    staff_id: UUID | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    rules_changed: int = 0,
) -> None:
    async with work.write() as ctx:
        await lock_assignment(ctx)
        await ctx.set_command("orders.replace_unavailable_staff")
        await placement.replace_stale(
            ctx,
            member=staff_id,
            first=from_date,
            last=to_date,
            rules_changed=bool(rules_changed),
        )


@task("orders.stop_work", attempts=3)
async def stop_work(
    work: Work,
    account_id: UUID,
    reason: str,
    before: datetime,
    ended_at: datetime | None = None,
) -> None:
    async with work.write() as ctx:
        await ctx.set_command("orders.stop_work")
        await stop_work_of(ctx, account_id, rules.StopReason(reason), before, ended_at)
