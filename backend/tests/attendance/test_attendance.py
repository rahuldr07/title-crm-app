from collections.abc import Iterator
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select, table, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import (
    MONDAY,
    Someone,
    acting,
    department,
    hire,
    holiday,
    moment,
    roster,
    shift,
)
from tests.conftest import provision
from tests.core.test_dependencies import serve
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Conflict, Forbidden, Invalid, Problem
from titlecrm.main import create_app
from titlecrm.modules.attendance import available_on, pay_facts, queries, service
from titlecrm.modules.attendance.models import Punch, RosterEntry
from titlecrm.modules.attendance.schemas import (
    CorrectionCreate,
    DayFilter,
    DecisionCreate,
    EntrySet,
    LateReasonCreate,
    LateWaive,
    LocationSet,
    OvertimeCreate,
    PendingFilter,
    PunchCreate,
    SettingsUpdate,
    SiteCreate,
    SwapCreate,
    SwapResponse,
)
from titlecrm.modules.permissions.models import BuiltinRole

TUESDAY = MONDAY + timedelta(days=1)
APPROVE = frozenset(
    {"attendance.approve_overtime", "attendance.approve_corrections", "attendance.approve_swaps"}
)


@pytest.fixture
async def world(company_engine: AsyncEngine, tenant: UUID) -> dict[str, Someone]:
    sales = await department(company_engine, tenant)
    search = await department(company_engine, tenant)
    admin = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    return {
        "admin": admin,
        "lead": await hire(company_engine, tenant, BuiltinRole.LEAD, (search,)),
        "other_lead": await hire(company_engine, tenant, BuiltinRole.LEAD, (sales,)),
        "asha": await hire(company_engine, tenant, BuiltinRole.STAFF, (search,)),
        "ben": await hire(company_engine, tenant, BuiltinRole.STAFF, (search,)),
        "cara": await hire(company_engine, tenant, BuiltinRole.STAFF, (sales,)),
    }


async def punch_at(
    engine: AsyncEngine, tenant: UUID, who: Someone, when: datetime, direction: str, **extra: Any
) -> None:
    async with transaction(engine, acting(tenant, who, when)) as ctx:
        await service.punch(ctx, PunchCreate(direction=direction, **extra))


async def worked_day(
    engine: AsyncEngine,
    tenant: UUID,
    who: Someone,
    day: date,
    span: tuple[tuple[int, int], tuple[int, int], bool],
) -> None:
    start, end, next_day = span
    await punch_at(engine, tenant, who, moment(day, *start), "in")
    finish = day + timedelta(days=1) if next_day else day
    await punch_at(engine, tenant, who, moment(finish, *end), "out")


async def day_of(engine: AsyncEngine, tenant: UUID, who: Someone, viewer: Someone, day: date):
    async with transaction(
        engine, acting(tenant, viewer, moment(date(2026, 10, 20), 12)), read_only=True
    ) as ctx:
        found = await queries.days(ctx, DayFilter(first=day, last=day, staff_member_id=who.member))
    return found[0]


async def test_an_overnight_shift_is_worked_for_its_full_length(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    us = await shift(company_engine, tenant, world["admin"])
    await roster(company_engine, tenant, world["admin"], world["asha"], us)
    await worked_day(company_engine, tenant, world["asha"], MONDAY, ((15, 30), (0, 30), True))
    found = await day_of(company_engine, tenant, world["asha"], world["asha"], MONDAY)
    assert found.worked_minutes == 540
    assert found.status == "present"
    assert found.late_minutes == 0
    assert found.overtime_minutes == 0
    async with transaction(
        company_engine, acting(tenant, world["asha"], moment(MONDAY, 1)), read_only=True
    ) as ctx:
        rows = await ctx.db.scalars(select(Punch.work_on))
        assert set(rows) == {MONDAY}


async def test_a_late_login_is_counted_past_the_grace_and_can_be_waived(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await worked_day(company_engine, tenant, world["asha"], MONDAY, ((9, 55), (18, 30), False))
    await worked_day(company_engine, tenant, world["asha"], TUESDAY, ((9, 38), (18, 30), False))
    wanted = DayFilter(first=MONDAY, last=TUESDAY)
    now = moment(date(2026, 10, 20), 12)
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        late = await queries.late_logins(ctx, wanted)
        assert [(row.work_on, row.late_minutes) for row in late] == [(MONDAY, 25)]
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        await service.add_late_reason(ctx, LateReasonCreate(work_on=MONDAY, reason="Power cut"))
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        await service.waive_late(
            ctx, LateWaive(staff_member_id=world["asha"].member, work_on=MONDAY, waived=True)
        )
        (row,) = await queries.late_logins(ctx, wanted)
        assert (row.reason, row.waived) == ("Power cut", True)
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.change_settings(
            ctx,
            SettingsUpdate(
                late_grace_minutes=30,
                overtime_min_minutes=15,
                overtime_monthly_cap_minutes=1200,
                overtime_needs_approval=True,
                overtime_rate_bps=20000,
            ),
        )
        assert await queries.late_logins(ctx, wanted) == []


async def test_a_punch_outside_a_site_is_flagged_and_location_needs_consent(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(MONDAY, 9, 30)
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.create_site(
            ctx,
            SiteCreate(name="Bengaluru", latitude=12.9279, longitude=77.6271, radius_metres=250),
        )
    asha = world["asha"]
    inside = {
        "location_consent": True,
        "latitude": 12.9280,
        "longitude": 77.6272,
        "accuracy_metres": 12,
    }
    away = {"location_consent": True, "latitude": 12.9600, "longitude": 77.6271}
    await punch_at(company_engine, tenant, asha, now, "in", **inside)
    await punch_at(company_engine, tenant, asha, now + timedelta(hours=2), "out", **away)
    await punch_at(company_engine, tenant, asha, now + timedelta(hours=3), "in")
    await punch_at(
        company_engine,
        tenant,
        asha,
        now + timedelta(hours=4),
        "out",
        latitude=12.9280,
        longitude=77.6272,
    )
    async with transaction(company_engine, acting(tenant, asha, now), read_only=True) as ctx:
        rows = list(await ctx.db.scalars(select(Punch).order_by(Punch.punched_at)))
    assert [(r.flag_reason.value if r.flag_reason else None) for r in rows] == [
        None,
        "outside_site",
        "no_location",
        "no_location",
    ]
    assert rows[0].site_id is not None
    assert rows[0].latitude is not None
    assert rows[3].latitude is None
    assert rows[3].location_consent is False


async def test_the_database_refuses_a_location_stored_without_consent(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    with pytest.raises(IntegrityError):
        async with transaction(
            company_engine, acting(tenant, world["asha"], moment(MONDAY, 9))
        ) as ctx:
            await ctx.db.execute(
                text(
                    "INSERT INTO attendance_punches (id, tenant_id, staff_member_id, direction,"
                    " punched_at, work_on, source, latitude, longitude)"
                    " VALUES (gen_random_uuid(), :t, :m, 'in', now(), current_date, 'app', 1, 1)"
                ),
                {"t": tenant, "m": world["asha"].member},
            )


async def test_punching_in_twice_or_out_before_in_is_refused(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha = world["asha"]
    with pytest.raises(Conflict) as out_first:
        await punch_at(company_engine, tenant, asha, moment(MONDAY, 9), "out")
    assert out_first.value.code == "attendance.not_in"
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 9), "in")
    with pytest.raises(Conflict) as twice:
        await punch_at(company_engine, tenant, asha, moment(MONDAY, 10), "in")
    assert twice.value.code == "attendance.already_in"


async def test_a_correction_adds_the_missing_punch_when_the_lead_approves(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await punch_at(company_engine, tenant, world["asha"], moment(MONDAY, 9, 30), "in")
    now = moment(date(2026, 10, 7), 10)
    assert (
        await day_of(company_engine, tenant, world["asha"], world["asha"], MONDAY)
    ).status == "missing_punch"
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        asked = await service.request_correction(
            ctx,
            CorrectionCreate(
                work_on=MONDAY,
                kind="missed_out",
                claimed_out_at=moment(MONDAY, 18, 30),
                reason="Forgot",
            ),
        )
    assert (asked.kind, asked.decision, asked.can_decide) == ("missed_out", None, False)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        with pytest.raises(Forbidden) as own:
            await service.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))
        assert own.value.code in {"permissions.missing", "permissions.own_request"}
    async with transaction(company_engine, acting(tenant, world["asha"], now, APPROVE)) as ctx:
        with pytest.raises(Forbidden) as self_decided:
            await service.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))
        assert self_decided.value.code == "permissions.own_request"
    async with transaction(company_engine, acting(tenant, world["other_lead"], now)) as ctx:
        with pytest.raises(Forbidden) as elsewhere:
            await service.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))
        assert elsewhere.value.code == "attendance.other_department"
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        await service.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        with pytest.raises(Conflict):
            await service.decide_correction(ctx, asked.id, DecisionCreate(decision="refused"))
    found = await day_of(company_engine, tenant, world["asha"], world["asha"], MONDAY)
    assert (found.status, found.worked_minutes) == ("present", 540)


async def test_a_refused_correction_changes_nothing_and_an_admin_may_decide_any(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, world["cara"], now)) as ctx:
        asked = await service.request_correction(
            ctx,
            CorrectionCreate(
                work_on=MONDAY,
                kind="no_punch",
                claimed_in_at=moment(MONDAY, 9, 30),
                claimed_out_at=moment(MONDAY, 18, 30),
                reason="Phone died",
            ),
        )
        with pytest.raises(Conflict):
            await service.request_correction(
                ctx,
                CorrectionCreate(
                    work_on=MONDAY,
                    kind="missed_in",
                    claimed_in_at=moment(MONDAY, 9),
                    reason="Again",
                ),
            )
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.decide_correction(
            ctx, asked.id, DecisionCreate(decision="refused", note="No evidence")
        )
    async with transaction(
        company_engine, acting(tenant, world["admin"], now), read_only=True
    ) as ctx:
        assert await ctx.db.scalar(select(func.count()).select_from(Punch)) == 0
        (row,) = await queries.corrections(ctx, PendingFilter())
        assert (row.decision, row.decision_note) == ("refused", "No evidence")


async def test_overtime_is_computed_against_the_shift_and_decided_by_the_department_lead(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await worked_day(company_engine, tenant, world["asha"], MONDAY, ((9, 30), (20, 0), False))
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        with pytest.raises(Invalid) as too_much:
            await service.claim_overtime(
                ctx, OvertimeCreate(work_on=MONDAY, minutes=120, reason="Big file")
            )
        assert too_much.value.code == "attendance.overtime_exceeds_worked"
        with pytest.raises(Invalid) as too_short:
            await service.claim_overtime(
                ctx, OvertimeCreate(work_on=MONDAY, minutes=5, reason="Big file")
            )
        assert too_short.value.code == "attendance.overtime_too_short"
        claim = await service.claim_overtime(
            ctx, OvertimeCreate(work_on=MONDAY, minutes=90, reason="Big file")
        )
        assert (claim.minutes, claim.computed_minutes, claim.can_decide) == (90, 90, False)
        with pytest.raises(Conflict) as dupe:
            await service.claim_overtime(
                ctx, OvertimeCreate(work_on=MONDAY, minutes=30, reason="Again")
            )
        assert dupe.value.code == "attendance.overtime_claimed"
    async with transaction(company_engine, acting(tenant, world["asha"], now, APPROVE)) as ctx:
        with pytest.raises(Forbidden) as own:
            await service.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))
        assert own.value.code == "permissions.own_request"
    async with transaction(company_engine, acting(tenant, world["other_lead"], now)) as ctx:
        with pytest.raises(Forbidden) as elsewhere:
            await service.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))
        assert elsewhere.value.code == "attendance.other_department"
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        pending = await queries.overtime(ctx, PendingFilter(pending=True))
        assert [(o.minutes, o.computed_minutes, o.can_decide) for o in pending] == [(90, 90, True)]
        await service.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        (mine,) = await queries.overtime(ctx, PendingFilter())
        assert mine.decision == "approved"
        assert mine.can_decide is False


async def test_a_lead_cannot_decide_their_own_overtime_even_in_their_department(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["lead"], day)
    await worked_day(company_engine, tenant, world["lead"], MONDAY, ((9, 30), (19, 30), False))
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        claim = await service.claim_overtime(
            ctx, OvertimeCreate(work_on=MONDAY, minutes=60, reason="Rush")
        )
        with pytest.raises(Forbidden) as own:
            await service.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))
        assert own.value.code == "permissions.own_request"
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))


async def test_the_monthly_overtime_cap_is_enforced(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await worked_day(company_engine, tenant, world["asha"], MONDAY, ((9, 30), (20, 0), False))
    await worked_day(company_engine, tenant, world["asha"], TUESDAY, ((9, 30), (20, 0), False))
    now = moment(date(2026, 10, 8), 10)
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.change_settings(
            ctx,
            SettingsUpdate(
                late_grace_minutes=10,
                overtime_min_minutes=15,
                overtime_monthly_cap_minutes=100,
                overtime_needs_approval=True,
                overtime_rate_bps=20000,
            ),
        )
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        await service.claim_overtime(ctx, OvertimeCreate(work_on=MONDAY, minutes=60, reason="a"))
        with pytest.raises(Conflict) as capped:
            await service.claim_overtime(
                ctx, OvertimeCreate(work_on=TUESDAY, minutes=60, reason="b")
            )
        assert capped.value.code == "attendance.overtime_cap"


async def test_a_claim_is_approved_at_once_when_the_company_turns_approval_off(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await worked_day(company_engine, tenant, world["asha"], MONDAY, ((9, 30), (20, 0), False))
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.change_settings(
            ctx,
            SettingsUpdate(
                late_grace_minutes=10,
                overtime_min_minutes=15,
                overtime_monthly_cap_minutes=1200,
                overtime_needs_approval=False,
                overtime_rate_bps=20000,
            ),
        )
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        claim = await service.claim_overtime(
            ctx, OvertimeCreate(work_on=MONDAY, minutes=60, reason="Rush")
        )
    assert (claim.decision, claim.decision_note, claim.can_decide) == (
        "approved",
        "Approval is not required.",
        False,
    )
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        assert await queries.overtime(ctx, PendingFilter(pending=True)) == []
        with pytest.raises(Conflict):
            await service.decide_overtime(ctx, claim.id, DecisionCreate(decision="refused"))
        facts = await pay_facts(ctx, [world["asha"].member], date(2026, 10, 1), date(2026, 10, 31))
    assert facts[world["asha"].member].claims == ((MONDAY, 60),)


async def test_a_swap_needs_the_cover_to_agree_then_the_lead_moves_the_shifts(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    us = await shift(company_engine, tenant, world["admin"], ("us", "15:30", 540))
    early = await shift(company_engine, tenant, world["admin"], ("early", "06:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], us)
    await roster(company_engine, tenant, world["admin"], world["ben"], early)
    now = moment(date(2026, 10, 1), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        swap = await service.request_swap(
            ctx,
            SwapCreate(cover_staff_member_id=world["ben"].member, work_on=MONDAY, reason="Wedding"),
        )
        assert (swap.cover_staff_member_id, swap.cover_response, swap.can_decide) == (
            world["ben"].member,
            None,
            False,
        )
        with pytest.raises(Invalid):
            await service.request_swap(
                ctx,
                SwapCreate(cover_staff_member_id=world["asha"].member, work_on=MONDAY, reason="x"),
            )
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        with pytest.raises(Conflict) as early_call:
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
        assert early_call.value.code == "attendance.cover_not_agreed"
    async with transaction(company_engine, acting(tenant, world["cara"], now)) as ctx:
        with pytest.raises(Problem):
            await service.respond_to_swap(ctx, swap.id, SwapResponse(agree=True))
    async with transaction(company_engine, acting(tenant, world["ben"], now)) as ctx:
        await service.respond_to_swap(ctx, swap.id, SwapResponse(agree=True))
    async with transaction(company_engine, acting(tenant, world["ben"], now, APPROVE)) as ctx:
        with pytest.raises(Forbidden) as party:
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
        assert party.value.code == "permissions.own_request"
    async with transaction(company_engine, acting(tenant, world["other_lead"], now)) as ctx:
        with pytest.raises(Forbidden) as elsewhere:
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
        assert elsewhere.value.code == "attendance.other_department"
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        (pending,) = await queries.swaps(ctx, PendingFilter(pending=True))
        assert pending.can_decide is True
        await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
    async with transaction(
        company_engine, acting(tenant, world["lead"], now), read_only=True
    ) as ctx:
        entries = {
            e.staff_member_id: (e.shift_id, e.source.value)
            for e in await ctx.db.scalars(select(RosterEntry))
        }
    assert entries == {
        world["asha"].member: (early, "swap"),
        world["ben"].member: (us, "swap"),
    }


async def test_a_cover_who_declines_closes_the_swap(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(date(2026, 10, 1), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        swap = await service.request_swap(
            ctx,
            SwapCreate(cover_staff_member_id=world["ben"].member, work_on=MONDAY, reason="Trip"),
        )
    async with transaction(company_engine, acting(tenant, world["ben"], now)) as ctx:
        await service.respond_to_swap(ctx, swap.id, SwapResponse(agree=False))
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        with pytest.raises(Conflict):
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
        assert await queries.swaps(ctx, PendingFilter(pending=True)) == []


async def test_availability_needs_active_rostered_and_not_a_staff_holiday(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await holiday(company_engine, tenant, TUESDAY)
    sunday = date(2026, 10, 11)
    now = moment(MONDAY, 9)
    async with transaction(
        company_engine, acting(tenant, world["admin"], now), read_only=True
    ) as ctx:
        ids = [world["asha"].member, world["cara"].member]
        assert await available_on(ctx, ids, MONDAY) == {
            world["asha"].member: True,
            world["cara"].member: False,
        }
        assert (await available_on(ctx, ids, TUESDAY))[world["asha"].member] is False
        assert (await available_on(ctx, ids, sunday))[world["asha"].member] is False
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.set_entry(
            ctx, EntrySet(staff_member_id=world["asha"].member, work_on=sunday, shift_id=day)
        )
    async with transaction(
        company_engine, acting(tenant, world["admin"], now), read_only=True
    ) as ctx:
        assert (await available_on(ctx, [world["asha"].member], sunday))[world["asha"].member]


async def test_a_lead_sees_their_department_and_staff_see_only_themselves(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(date(2026, 10, 7), 10)
    wanted = DayFilter(first=MONDAY, last=MONDAY)
    async with transaction(
        company_engine, acting(tenant, world["lead"], now), read_only=True
    ) as ctx:
        seen = {d.staff_member_id for d in await queries.days(ctx, wanted)}
    assert seen == {world["lead"].member, world["asha"].member, world["ben"].member}
    async with transaction(
        company_engine, acting(tenant, world["admin"], now), read_only=True
    ) as ctx:
        assert len({d.staff_member_id for d in await queries.days(ctx, wanted)}) == 6
    async with transaction(
        company_engine, acting(tenant, world["asha"], now), read_only=True
    ) as ctx:
        own = await queries.days(ctx, wanted)
        assert {d.staff_member_id for d in own} == {world["asha"].member}
        assert {d.staff_member_id for d in await queries.late_logins(ctx, wanted)} <= {
            world["asha"].member
        }
        with pytest.raises(Forbidden):
            await queries.days(
                ctx, DayFilter(first=MONDAY, last=MONDAY, staff_member_id=world["ben"].member)
            )
        mine = await queries.days(
            ctx, DayFilter(first=MONDAY, last=MONDAY, staff_member_id=world["asha"].member)
        )
        assert len(mine) == 1


async def test_every_command_checks_its_capability(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(MONDAY, 9)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        with pytest.raises(Forbidden) as manage:
            await service.create_site(ctx, SiteCreate(name="X", latitude=1, longitude=1))
        assert "attendance.manage" in manage.value.detail
        with pytest.raises(Forbidden):
            await service.set_entry(
                ctx, EntrySet(staff_member_id=world["asha"].member, work_on=MONDAY)
            )
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        with pytest.raises(Forbidden):
            await service.create_site(ctx, SiteCreate(name="X", latitude=1, longitude=1))
    assert "attendance.manage" not in world["lead"].capabilities
    assert {"attendance.punch", "attendance.view"} <= world["lead"].capabilities
    assert "attendance.view" not in world["asha"].capabilities
    assert "attendance.punch" in world["asha"].capabilities
    assert "attendance.manage" in world["admin"].capabilities


async def test_a_company_cannot_see_another_companys_attendance(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    day = await shift(company_engine, tenant, world["admin"], ("india", "09:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], day)
    await worked_day(company_engine, tenant, world["asha"], MONDAY, ((9, 30), (18, 30), False))
    other = await provision(company_engine)
    stranger = await hire(company_engine, other, BuiltinRole.ADMIN)
    async with transaction(
        company_engine, acting(other, stranger, moment(MONDAY, 12)), read_only=True
    ) as ctx:
        for name in (
            "attendance_punches",
            "attendance_shifts",
            "attendance_roster_days",
            "attendance_settings",
        ):
            assert await ctx.db.scalar(select(func.count()).select_from(table(name))) == 0
        assert await queries.shifts(ctx) == []
        assert await available_on(ctx, [world["asha"].member], MONDAY) == {
            world["asha"].member: False
        }


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


async def test_the_api_punches_and_reads_today(
    served: tuple[FastAPI, TestClient], tenant: UUID, world: dict[str, Someone]
) -> None:
    app, http = served
    asha = world["asha"]
    app.dependency_overrides[identity] = lambda: Identity(
        tenant, UserActor(asha.account), asha.capabilities
    )
    made = http.post("/api/attendance/punch", json={"direction": "in"})
    assert made.status_code == 201, made.text
    assert made.json()["direction"] == "in"
    today = http.get("/api/attendance/today")
    assert today.status_code == 200
    assert today.json()["on_the_clock"] is True
    assert today.json()["staff_tz"] == "Asia/Kolkata"
    assert http.get("/api/attendance/roster?first=2026-10-05&last=2026-10-11").status_code == 403
    assert (
        http.post(
            "/api/attendance/sites/add", json={"name": "x", "latitude": 1, "longitude": 1}
        ).status_code
        == 403
    )
    admin = world["admin"]
    app.dependency_overrides[identity] = lambda: Identity(
        tenant, UserActor(admin.account), admin.capabilities
    )
    site = http.post(
        "/api/attendance/sites/add",
        json={"name": "Hyderabad", "latitude": 17.4435, "longitude": 78.3772},
    )
    assert site.status_code == 201
    assert site.json()["radius_metres"] == 250
    rostered = http.get("/api/attendance/roster?first=2026-10-05&last=2026-10-11")
    assert rostered.status_code == 200
    assert len(rostered.json()) == 6


async def test_the_api_sets_a_weekly_pattern_from_json_day_numbers(
    served: tuple[FastAPI, TestClient], tenant: UUID, world: dict[str, Someone]
) -> None:
    app, http = served
    admin = world["admin"]
    app.dependency_overrides[identity] = lambda: Identity(
        tenant, UserActor(admin.account), admin.capabilities
    )
    made = http.post(
        "/api/attendance/shifts/add",
        json={"code": "india", "name": "India", "starts_at": "09:30", "duration_minutes": 540},
    ).json()
    week = {str(day): made["id"] for day in range(1, 6)}
    pattern = {"staff_member_id": str(world["asha"].member), "days": week}
    assert http.post("/api/attendance/roster/pattern", json=pattern).status_code == 204
    shown = http.get(
        "/api/attendance/roster",
        params={
            "first": "2026-10-05",
            "last": "2026-10-11",
            "staff_member_id": pattern["staff_member_id"],
        },
    )
    assert shown.status_code == 200, shown.text
    bad = {**pattern, "days": {"8": made["id"]}}
    assert http.post("/api/attendance/roster/pattern", json=bad).status_code == 422


async def test_a_correction_cannot_claim_a_time_in_the_future(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(MONDAY, 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        with pytest.raises(Invalid) as future:
            await service.request_correction(
                ctx,
                CorrectionCreate(
                    work_on=MONDAY,
                    kind="missed_in",
                    claimed_in_at=moment(MONDAY + timedelta(days=1), 8),
                    reason="Early",
                ),
            )
    assert future.value.code == "attendance.correction_future"


async def test_a_correction_that_duplicates_existing_punches_is_refused(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    await punch_at(company_engine, tenant, world["asha"], moment(MONDAY, 9, 30), "in")
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        with pytest.raises(Conflict) as whole:
            await service.request_correction(
                ctx,
                CorrectionCreate(
                    work_on=MONDAY,
                    kind="no_punch",
                    claimed_in_at=moment(MONDAY, 9),
                    claimed_out_at=moment(MONDAY, 18),
                    reason="Again",
                ),
            )
        with pytest.raises(Conflict) as doubled:
            await service.request_correction(
                ctx,
                CorrectionCreate(
                    work_on=MONDAY,
                    kind="missed_in",
                    claimed_in_at=moment(MONDAY, 9),
                    reason="Again",
                ),
            )
        with pytest.raises(Invalid) as backwards:
            await service.request_correction(
                ctx,
                CorrectionCreate(
                    work_on=MONDAY,
                    kind="missed_out",
                    claimed_out_at=moment(MONDAY, 9),
                    reason="Early",
                ),
            )
    assert whole.value.code == doubled.value.code == "attendance.correction_conflicts"
    assert backwards.value.code == "attendance.correction_order"


async def test_a_swap_across_departments_needs_an_approver_for_both(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    us = await shift(company_engine, tenant, world["admin"], ("us", "15:30", 540))
    early = await shift(company_engine, tenant, world["admin"], ("early", "06:30", 540))
    await roster(company_engine, tenant, world["admin"], world["asha"], us)
    await roster(company_engine, tenant, world["admin"], world["cara"], early)
    now = moment(date(2026, 10, 1), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        swap = await service.request_swap(
            ctx,
            SwapCreate(cover_staff_member_id=world["cara"].member, work_on=MONDAY, reason="Trade"),
        )
    async with transaction(company_engine, acting(tenant, world["cara"], now)) as ctx:
        await service.respond_to_swap(ctx, swap.id, SwapResponse(agree=True))
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        with pytest.raises(Forbidden) as one_side:
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
        assert one_side.value.code == "attendance.other_department"
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))


async def test_a_past_day_is_bad_input_to_ask_and_a_wrong_state_to_approve(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(date(2026, 10, 1), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        with pytest.raises(Invalid) as asked:
            await service.request_swap(
                ctx,
                SwapCreate(
                    cover_staff_member_id=world["ben"].member,
                    work_on=date(2026, 9, 30),
                    reason="Late",
                ),
            )
        swap = await service.request_swap(
            ctx,
            SwapCreate(cover_staff_member_id=world["ben"].member, work_on=MONDAY, reason="Trip"),
        )
    async with transaction(company_engine, acting(tenant, world["ben"], now)) as ctx:
        await service.respond_to_swap(ctx, swap.id, SwapResponse(agree=True))
    later = moment(TUESDAY, 10)
    async with transaction(company_engine, acting(tenant, world["lead"], later)) as ctx:
        with pytest.raises(Conflict) as decided:
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
    assert (asked.value.code, decided.value.code) == (
        "attendance.swap_past",
        "attendance.swap_expired",
    )


async def test_a_swap_for_a_day_the_requester_has_no_shift_is_refused(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    early = await shift(company_engine, tenant, world["admin"], ("early", "06:30", 540))
    await roster(company_engine, tenant, world["admin"], world["ben"], early)
    now = moment(date(2026, 10, 1), 10)
    async with transaction(company_engine, acting(tenant, world["asha"], now)) as ctx:
        swap = await service.request_swap(
            ctx,
            SwapCreate(cover_staff_member_id=world["ben"].member, work_on=MONDAY, reason="Trade"),
        )
    async with transaction(company_engine, acting(tenant, world["ben"], now)) as ctx:
        await service.respond_to_swap(ctx, swap.id, SwapResponse(agree=True))
    async with transaction(company_engine, acting(tenant, world["lead"], now)) as ctx:
        with pytest.raises(Conflict) as none:
            await service.decide_swap(ctx, swap.id, DecisionCreate(decision="approved"))
    assert none.value.code == "attendance.swap_no_shift"


async def test_a_night_shift_out_files_under_the_shift_it_closes(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    admin, asha = world["admin"], world["asha"]
    night = await shift(company_engine, tenant, admin, ("night", "22:00", 480))
    noon = await shift(company_engine, tenant, admin, ("noon", "12:00", 480))
    await roster(company_engine, tenant, admin, asha, night)
    async with transaction(company_engine, acting(tenant, admin, moment(MONDAY, 1))) as ctx:
        await service.set_entry(
            ctx, EntrySet(staff_member_id=asha.member, work_on=TUESDAY, shift_id=noon)
        )
    await worked_day(company_engine, tenant, asha, MONDAY, ((22, 0), (9, 0), True))
    async with transaction(
        company_engine, acting(tenant, asha, moment(TUESDAY, 10)), read_only=True
    ) as ctx:
        assert set(await ctx.db.scalars(select(Punch.work_on))) == {MONDAY}


async def test_a_punch_inside_a_farther_larger_site_is_not_flagged(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    now = moment(MONDAY, 9, 30)
    async with transaction(company_engine, acting(tenant, world["admin"], now)) as ctx:
        await service.create_site(
            ctx, SiteCreate(name="Kiosk", latitude=12.9279, longitude=77.6271, radius_metres=50)
        )
        campus = await service.create_site(
            ctx, SiteCreate(name="Campus", latitude=12.9320, longitude=77.6271, radius_metres=1000)
        )
    here = {"location_consent": True, "latitude": 12.9290, "longitude": 77.6271}
    await punch_at(company_engine, tenant, world["asha"], now, "in", **here)
    async with transaction(
        company_engine, acting(tenant, world["asha"], now), read_only=True
    ) as ctx:
        (row,) = await ctx.db.scalars(select(Punch))
    assert (row.site_id, row.flag_reason) == (campus.id, None)


async def test_corrections_and_swaps_page_newest_first_behind_a_whole_cursor(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    days = [MONDAY + timedelta(days=n) for n in range(3)]
    async with transaction(
        company_engine, acting(tenant, world["asha"], moment(date(2026, 10, 9), 10))
    ) as ctx:
        made = [
            await service.request_correction(
                ctx,
                CorrectionCreate(
                    work_on=day,
                    kind="no_punch",
                    claimed_in_at=moment(day, 9, 30),
                    claimed_out_at=moment(day, 18, 30),
                    reason="Phone died",
                ),
            )
            for day in days
        ]
        first = await queries.corrections(ctx, PendingFilter(limit=2))
        cursor = {"before_at": first[-1].created_at, "before_id": first[-1].id}
        rest = await queries.corrections(ctx, PendingFilter(**cursor))
    assert [r.id for r in first + rest] == [m.id for m in made[::-1]]
    async with transaction(
        company_engine, acting(tenant, world["asha"], moment(date(2026, 10, 1), 10))
    ) as ctx:
        swaps = [
            await service.request_swap(
                ctx,
                SwapCreate(cover_staff_member_id=world["ben"].member, work_on=day, reason="Trip"),
            )
            for day in days
        ]
        (newest,) = await queries.swaps(ctx, PendingFilter(limit=1))
        older = await queries.swaps(
            ctx, PendingFilter(before_at=newest.created_at, before_id=newest.id)
        )
    assert [newest.id, *(r.id for r in older)] == [m.id for m in swaps[::-1]]
    with pytest.raises(ValidationError):
        PendingFilter(before_id=newest.id)


async def where_on(
    engine: AsyncEngine, tenant: UUID, who: Someone, viewer: Someone, day: date
) -> str | None:
    found = await day_of(engine, tenant, who, viewer, day)
    return found.location.value if found.location else None


async def test_the_first_punch_of_the_day_sets_the_location_and_it_defaults_to_the_office(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha, ben, lead = world["asha"], world["ben"], world["lead"]
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) is None
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 9), "in", location="home")
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 13), "out", location="office")
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 14), "in", location="office")
    await punch_at(company_engine, tenant, ben, moment(MONDAY, 9), "in")
    assert await where_on(company_engine, tenant, asha, lead, MONDAY) == "home"
    assert await where_on(company_engine, tenant, ben, lead, MONDAY) == "office"
    async with transaction(
        company_engine, acting(tenant, asha, moment(MONDAY, 15)), read_only=True
    ) as ctx:
        today = await queries.today(ctx)
    assert (today.day.location, today.last_location) == ("home", "home")


async def test_the_person_can_switch_the_location_the_same_day_but_not_after(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha = world["asha"]
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 9), "in")
    async with transaction(company_engine, acting(tenant, asha, moment(MONDAY, 11))) as ctx:
        await service.set_location(ctx, LocationSet(work_on=MONDAY, location="home"))
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) == "home"
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 18), "out")
    async with transaction(company_engine, acting(tenant, asha, moment(TUESDAY, 9))) as ctx:
        with pytest.raises(Conflict) as late:
            await service.set_location(ctx, LocationSet(work_on=MONDAY, location="office"))
    assert late.value.code == "attendance.location_past_day"
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) == "home"


async def test_a_correction_carries_the_location_and_the_lead_applies_it(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha, lead = world["asha"], world["lead"]
    await worked_day(company_engine, tenant, asha, MONDAY, ((9, 0), (17, 0), False))
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, asha, now)) as ctx:
        asked = await service.request_correction(
            ctx,
            CorrectionCreate(
                work_on=MONDAY, kind="no_punch", location="home", reason="Worked from home"
            ),
        )
    assert (asked.kind, asked.location) == ("no_punch", "home")
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) == "office"
    async with transaction(company_engine, acting(tenant, lead, now)) as ctx:
        await service.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) == "home"
    found = await day_of(company_engine, tenant, asha, asha, MONDAY)
    assert found.worked_minutes == 480


async def test_a_location_correction_for_a_day_with_no_punches_is_refused(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha, lead = world["asha"], world["lead"]
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, acting(tenant, asha, now)) as ctx:
        with pytest.raises(Conflict) as refused:
            await service.request_correction(
                ctx,
                CorrectionCreate(work_on=MONDAY, kind="missed_in", location="home", reason="WFH"),
            )
    assert refused.value.code == "attendance.correction_no_punches"
    async with transaction(company_engine, acting(tenant, asha, now)) as ctx:
        asked = await service.request_correction(
            ctx,
            CorrectionCreate(
                work_on=MONDAY,
                kind="missed_in",
                claimed_in_at=moment(MONDAY, 9),
                location="home",
                reason="WFH",
            ),
        )
    async with transaction(company_engine, acting(tenant, lead, now)) as ctx:
        await service.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) == "home"


async def test_a_day_without_punches_reads_no_location_until_one_exists(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha = world["asha"]
    async with transaction(company_engine, acting(tenant, asha, moment(MONDAY, 8))) as ctx:
        await service.set_location(ctx, LocationSet(work_on=MONDAY, location="home"))
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) is None
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 9), "in")
    assert await where_on(company_engine, tenant, asha, asha, MONDAY) == "home"


async def test_the_home_choice_reaches_only_those_who_may_see_the_day(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha, ben = world["asha"], world["ben"]
    await punch_at(company_engine, tenant, asha, moment(MONDAY, 9), "in", location="home")
    async with transaction(
        company_engine, acting(tenant, ben, moment(MONDAY, 12)), read_only=True
    ) as ctx:
        with pytest.raises(Forbidden):
            await queries.days(
                ctx, DayFilter(first=MONDAY, last=MONDAY, staff_member_id=asha.member)
            )
    async with transaction(
        company_engine, acting(tenant, world["other_lead"], moment(MONDAY, 12)), read_only=True
    ) as ctx:
        with pytest.raises(Forbidden):
            await queries.days(
                ctx, DayFilter(first=MONDAY, last=MONDAY, staff_member_id=asha.member)
            )
    async with transaction(
        company_engine, acting(tenant, world["lead"], moment(MONDAY, 12)), read_only=True
    ) as ctx:
        seen = await queries.days(
            ctx, DayFilter(first=MONDAY, last=MONDAY, staff_member_id=asha.member)
        )
    assert seen[0].location == "home"


async def test_choosing_office_at_check_in_overrides_a_home_picked_earlier(
    company_engine: AsyncEngine, tenant: UUID, world: dict[str, Someone]
) -> None:
    asha, ben = world["asha"], world["ben"]
    cases: list[tuple[Someone, dict[str, Any], str]] = [
        (asha, {"location": "office"}, "office"),
        (ben, {}, "home"),
    ]
    for who, punch_kwargs, expected in cases:
        async with transaction(company_engine, acting(tenant, who, moment(MONDAY, 8))) as ctx:
            await service.set_location(ctx, LocationSet(work_on=MONDAY, location="home"))
        await punch_at(company_engine, tenant, who, moment(MONDAY, 9), "in", **punch_kwargs)
        assert await where_on(company_engine, tenant, who, who, MONDAY) == expected
