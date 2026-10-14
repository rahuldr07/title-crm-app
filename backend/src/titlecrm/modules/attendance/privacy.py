from typing import Any
from uuid import UUID

from sqlalchemy import or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.export import plain_all
from titlecrm.modules.attendance.models import (
    Correction,
    LateReview,
    OvertimeClaim,
    Punch,
    ShiftSwap,
)

LIMIT = 2000


async def export_person(ctx: RequestContext, member: UUID) -> dict[str, Any]:
    punches = await ctx.db.scalars(
        select(Punch)
        .where(Punch.staff_member_id == member)
        .order_by(Punch.punched_at.desc())
        .limit(LIMIT)
    )
    corrections = await ctx.db.scalars(
        select(Correction)
        .where(Correction.staff_member_id == member)
        .order_by(Correction.work_on.desc())
        .limit(LIMIT)
    )
    overtime = await ctx.db.scalars(
        select(OvertimeClaim)
        .where(OvertimeClaim.staff_member_id == member)
        .order_by(OvertimeClaim.work_on.desc())
        .limit(LIMIT)
    )
    swaps = await ctx.db.scalars(
        select(ShiftSwap)
        .where(
            or_(
                ShiftSwap.requester_staff_member_id == member,
                ShiftSwap.cover_staff_member_id == member,
            )
        )
        .order_by(ShiftSwap.work_on.desc())
        .limit(LIMIT)
    )
    late = await ctx.db.scalars(
        select(LateReview)
        .where(LateReview.staff_member_id == member)
        .order_by(LateReview.work_on.desc())
        .limit(LIMIT)
    )
    return {
        "punches": plain_all(
            punches,
            (
                "direction",
                "punched_at",
                "work_on",
                "source",
                "location_consent",
                "latitude",
                "longitude",
                "flag_reason",
            ),
        ),
        "corrections": plain_all(
            corrections,
            (
                "work_on",
                "kind",
                "claimed_in_at",
                "claimed_out_at",
                "reason",
                "decision",
                "decided_at",
                "decision_note",
            ),
        ),
        "overtime_claims": plain_all(
            overtime,
            (
                "work_on",
                "minutes",
                "reason",
                "decision",
                "decided_at",
                "decision_note",
            ),
        ),
        "shift_swaps": plain_all(
            swaps,
            (
                "work_on",
                "requester_staff_member_id",
                "cover_staff_member_id",
                "reason",
                "cover_response",
                "decision",
                "decided_at",
            ),
        ),
        "late_reviews": plain_all(late, ("work_on", "reason", "waived")),
    }
