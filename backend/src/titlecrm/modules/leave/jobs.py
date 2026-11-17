from uuid import UUID

from sqlalchemy import select, update

from titlecrm.core.jobs import Work, defer, task
from titlecrm.modules.attendance import lock_person
from titlecrm.modules.leave import rules
from titlecrm.modules.leave.loading import LIVE, person, resequence_unpaid
from titlecrm.modules.leave.models import CompOff, LeaveRequest, LeaveType
from titlecrm.modules.leave.service import JOB
from titlecrm.modules.staff import payees

CANCEL_AFTER_LEAVING = "leave.cancel_after_leaving"
LEFT = "Left the company."


@task(CANCEL_AFTER_LEAVING, attempts=3)
async def cancel_after_leaving(work: Work, staff_id: UUID) -> None:
    async with work.write() as ctx:
        await ctx.set_command(CANCEL_AFTER_LEAVING, LEFT)
        await lock_person(ctx, staff_id)
        found = await payees(ctx, [staff_id])
        last_day = found[0].left_on if found else None
        if last_day is None:
            return
        rows = list(
            await ctx.db.scalars(
                select(LeaveRequest)
                .where(
                    LeaveRequest.staff_member_id == staff_id,
                    LeaveRequest.status.in_(LIVE),
                    LeaveRequest.starts_on > last_day,
                )
                .with_for_update()
            )
        )
        approved = [r for r in rows if r.status is rules.Status.APPROVED]
        for row in rows:
            row.status = rules.Status.CANCELLED
            row.cancelled_at = ctx.now
        await ctx.db.execute(
            update(CompOff)
            .where(CompOff.staff_member_id == staff_id, CompOff.status == rules.Status.WAITING)
            .values(status=rules.Status.DECLINED, decided_at=ctx.now, decision_note=LEFT)
        )
        await ctx.db.flush()
        if not approved:
            return
        who = await person(ctx, staff_id)
        for kind in {r.leave_type_id for r in approved}:
            await resequence_unpaid(ctx, who, await ctx.db.get_one(LeaveType, kind))
        await defer(
            ctx,
            JOB,
            staff_id=staff_id,
            from_date=min(r.starts_on for r in approved),
            to_date=max(r.ends_on for r in approved),
        )
