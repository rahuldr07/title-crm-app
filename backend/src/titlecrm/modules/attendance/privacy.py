from typing import Any
from uuid import UUID

from sqlalchemy import or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.export import plain_all, trim
from titlecrm.modules.attendance.models import (
    Correction,
    LateReview,
    OvertimeClaim,
    Punch,
    ShiftSwap,
    WorkPlace,
)

LIMIT = 2000


async def export_person(ctx: RequestContext, member: UUID) -> dict[str, Any]:
    punches = await ctx.db.scalars(
        select(Punch)
        .where(Punch.staff_member_id == member)
        .order_by(Punch.punched_at.desc())
        .limit(LIMIT + 1)
    )
    corrections = await ctx.db.scalars(
        select(Correction)
        .where(Correction.staff_member_id == member)
        .order_by(Correction.work_on.desc())
        .limit(LIMIT + 1)
    )
    overtime = await ctx.db.scalars(
        select(OvertimeClaim)
        .where(OvertimeClaim.staff_member_id == member)
        .order_by(OvertimeClaim.work_on.desc())
        .limit(LIMIT + 1)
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
        .limit(LIMIT + 1)
    )
    late = await ctx.db.scalars(
        select(LateReview)
        .where(LateReview.staff_member_id == member)
        .order_by(LateReview.work_on.desc())
        .limit(LIMIT + 1)
    )
    places = await ctx.db.scalars(
        select(WorkPlace)
        .where(WorkPlace.staff_member_id == member)
        .order_by(WorkPlace.work_on.desc())
        .limit(LIMIT + 1)
    )
    kept = {
        name: trim(rows, LIMIT)
        for name, rows in (
            ("punches", punches),
            ("corrections", corrections),
            ("overtime_claims", overtime),
            ("shift_swaps", swaps),
            ("late_reviews", late),
            ("work_places", places),
        )
    }
    punches, corrections, overtime, swaps, late, places = (
        kept[name][0]
        for name in (
            "punches",
            "corrections",
            "overtime_claims",
            "shift_swaps",
            "late_reviews",
            "work_places",
        )
    )
    return {
        "truncated": [name for name, (_, cut) in kept.items() if cut],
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
                "location",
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
        "work_places": plain_all(places, ("work_on", "location")),
    }
