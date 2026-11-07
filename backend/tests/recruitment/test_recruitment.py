from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, department, moment
from tests.payroll.conftest import ctx_for
from tests.recruitment.conftest import Payroll
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden
from titlecrm.modules.recruitment import queries, service
from titlecrm.modules.recruitment.rules import Stage
from titlecrm.modules.recruitment.schemas import (
    CandidateCreate,
    CandidateFilter,
    JoinCreate,
    JoinedOut,
    OpeningCreate,
    OpeningFilter,
    RejectCreate,
    WithdrawCreate,
)

NOW = moment(date(2026, 10, 14), 11)
JOINED = date(2026, 10, 14)


async def opening(engine: AsyncEngine, tenant: UUID, admin: Someone, seats: int = 1) -> UUID:
    dep = await department(engine, tenant)
    async with transaction(engine, ctx_for(tenant, admin, NOW)) as ctx:
        made = await service.create_opening(
            ctx,
            OpeningCreate(title="Title searcher", department_id=dep, seats=seats, reason="Backlog"),
        )
    return made.id


async def candidate(
    engine: AsyncEngine, tenant: UUID, admin: Someone, job: UUID, name: str
) -> UUID:
    async with transaction(engine, ctx_for(tenant, admin, NOW)) as ctx:
        made = await service.create_candidate(
            ctx,
            CandidateCreate(
                opening_id=job, full_name=name, experience_years=Decimal("2.5"), source="Naukri"
            ),
        )
    return made.id


async def advance_to(
    engine: AsyncEngine, tenant: UUID, admin: Someone, who: UUID, last: Stage
) -> None:
    for _ in range(4):
        async with transaction(engine, ctx_for(tenant, admin, NOW)) as ctx:
            moved = await service.advance_candidate(ctx, who)
        if moved.stage is last:
            return


async def join(
    engine: AsyncEngine, tenant: UUID, admin: Someone, who: UUID, **extra: Any
) -> JoinedOut:
    async with transaction(engine, ctx_for(tenant, admin, NOW)) as ctx:
        return await service.join_candidate(ctx, who, JoinCreate(joined_on=JOINED, **extra))


async def test_a_name_the_schema_keeps_is_stored_as_sent(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        job = await service.create_opening(ctx, OpeningCreate(title="\x1f", seats=1, reason="\x1f"))
        person = await service.create_candidate(
            ctx, CandidateCreate(opening_id=job.id, full_name="\x1f", source="  Naukri  ")
        )
    assert (job.title, job.reason, person.full_name, person.source) == (
        "\x1f",
        "\x1f",
        "\x1f",
        "Naukri",
    )


async def test_a_candidate_walks_the_pipeline_and_joining_creates_the_staff_record(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    ravi = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    with pytest.raises(Conflict) as early:
        await join(company_engine, tenant, payroll.admin, ravi)
    assert early.value.code == "recruitment.not_verified"
    await advance_to(company_engine, tenant, payroll.admin, ravi, Stage.VERIFICATION)
    with pytest.raises(Conflict) as jump:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await service.advance_candidate(ctx, ravi)
    assert jump.value.code == "recruitment.use_join"
    done = await join(company_engine, tenant, payroll.admin, ravi)
    assert done.candidate.stage is Stage.JOINED
    assert done.staff.full_name == "Ravi Naidu"
    assert done.staff.origin.value == "hired"
    assert len(done.staff.department_ids) == 1
    with owner.connect() as db:
        linked = db.execute(
            text("SELECT candidate_id FROM staff_members WHERE id = :m"), {"m": done.staff.id}
        ).scalar_one()
        events = (
            db.execute(
                text(
                    "SELECT to_stage FROM recruit_events"
                    " WHERE candidate_id = :c ORDER BY occurred_at"
                ),
                {"c": ravi},
            )
            .scalars()
            .all()
        )
    assert linked == ravi
    assert events[0] == "applied"
    assert events[-1] == "joined"


async def test_joining_twice_creates_one_staff_record(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    ravi = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    await advance_to(company_engine, tenant, payroll.admin, ravi, Stage.VERIFICATION)
    await join(company_engine, tenant, payroll.admin, ravi)
    with pytest.raises(Conflict) as again:
        await join(company_engine, tenant, payroll.admin, ravi)
    assert again.value.code == "recruitment.already_joined"
    with owner.connect() as db:
        count = db.execute(
            text("SELECT count(*) FROM staff_members WHERE candidate_id = :c"), {"c": ravi}
        ).scalar_one()
    assert count == 1


async def test_the_database_holds_one_staff_record_per_candidate(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    ravi = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    await advance_to(company_engine, tenant, payroll.admin, ravi, Stage.VERIFICATION)
    await join(company_engine, tenant, payroll.admin, ravi)
    with (
        owner.begin() as db,
        pytest.raises(Exception, match="uq_staff_members_tenant_id_candidate_id"),
    ):
        db.execute(
            text(
                "INSERT INTO staff_members"
                " (id, tenant_id, full_name, origin, joined_on, candidate_id)"
                " SELECT gen_random_uuid(), tenant_id, 'Twin', 'hired', '2026-10-14', candidate_id"
                " FROM staff_members WHERE candidate_id = :c"
            ),
            {"c": ravi},
        )


async def test_a_failed_join_rolls_the_whole_move_back(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    ravi = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    await advance_to(company_engine, tenant, payroll.admin, ravi, Stage.VERIFICATION)
    await join(company_engine, tenant, payroll.admin, ravi, employee_code="E-1")
    job2 = await opening(company_engine, tenant, payroll.admin)
    meera = await candidate(company_engine, tenant, payroll.admin, job2, "Meera Iyer")
    await advance_to(company_engine, tenant, payroll.admin, meera, Stage.VERIFICATION)
    with pytest.raises(Conflict) as taken:
        await join(company_engine, tenant, payroll.admin, meera, employee_code="E-1")
    assert taken.value.code == "staff.code_taken"
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        shown = await queries.candidate(ctx, meera)
    assert shown.candidate.stage is Stage.VERIFICATION
    assert shown.candidate.staff_member_id is None


async def test_seats_limit_joiners_and_a_closed_opening_takes_no_one(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin, seats=1)
    first = await candidate(company_engine, tenant, payroll.admin, job, "First Person")
    second = await candidate(company_engine, tenant, payroll.admin, job, "Second Person")
    for who in (first, second):
        await advance_to(company_engine, tenant, payroll.admin, who, Stage.VERIFICATION)
    await join(company_engine, tenant, payroll.admin, first)
    with pytest.raises(Conflict) as full:
        await join(company_engine, tenant, payroll.admin, second)
    assert full.value.code == "recruitment.no_seat"
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        await service.close_opening(ctx, job)
    with pytest.raises(Conflict) as closed:
        await candidate(company_engine, tenant, payroll.admin, job, "Late Person")
    assert closed.value.code == "recruitment.opening_closed"
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        listed = await queries.openings(ctx, OpeningFilter())
    assert [(o.seats, o.filled, o.status.value) for o in listed] == [(1, 1, "closed")]


async def test_reject_and_bring_back(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    who = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        out = await service.reject_candidate(ctx, who, RejectCreate(reason="Salary mismatch"))
        assert out.stage is Stage.REJECTED
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        back = await service.reopen_candidate(ctx, who)
    assert back.stage is Stage.APPLIED
    assert back.rejected_reason is None
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        listed = await queries.candidates(ctx, CandidateFilter(stage=Stage.APPLIED))
        history = await queries.candidate(ctx, who)
    assert len(listed) == 1
    assert [e.to_stage for e in history.events] == ["applied", "rejected", "applied"]


async def test_hiring_needs_the_capabilities(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    with pytest.raises(Forbidden):
        await candidate(company_engine, tenant, payroll.asha, job, "Ravi Naidu")
    with pytest.raises(Forbidden):
        async with transaction(
            company_engine, ctx_for(tenant, payroll.asha, NOW), read_only=True
        ) as ctx:
            await queries.openings(ctx, OpeningFilter())


async def test_openings_and_candidates_page_by_a_cursor(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    jobs = [await opening(company_engine, tenant, payroll.admin) for _ in range(3)]
    people = [await candidate(company_engine, tenant, payroll.admin, jobs[0], n) for n in "ABC"]
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        first = await queries.openings(ctx, OpeningFilter(limit=2))
        rest = await queries.openings(
            ctx, OpeningFilter(before_at=first[-1].opened_at, before_id=first[-1].id)
        )
        seen = await queries.candidates(ctx, CandidateFilter(limit=1))
        later = await queries.candidates(
            ctx, CandidateFilter(before_at=seen[-1].applied_at, before_id=seen[-1].id)
        )
    assert [x.id for x in first + rest] == jobs[::-1]
    assert [x.id for x in seen + later] == people[::-1]
    with pytest.raises(ValueError, match="together"):
        CandidateFilter(before_id=people[0])


async def test_a_candidate_moves_back_one_stage_and_on_again(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    who = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    with pytest.raises(Conflict) as first:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await service.move_back_candidate(ctx, who)
    assert first.value.code == "recruitment.no_previous"
    await advance_to(company_engine, tenant, payroll.admin, who, Stage.INTERVIEW)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        back = await service.move_back_candidate(ctx, who)
    assert back.stage is Stage.SCREENED
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        again = await service.advance_candidate(ctx, who)
    assert again.stage is Stage.INTERVIEW
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        history = await queries.candidate(ctx, who)
    assert [(e.from_stage, e.to_stage) for e in history.events][-2:] == [
        ("interview", "screened"),
        ("screened", "interview"),
    ]


async def test_a_withdrawn_candidate_keeps_the_reason_and_reopens_at_the_stage_left(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    who = await candidate(company_engine, tenant, payroll.admin, job, "Meera Iyer")
    await advance_to(company_engine, tenant, payroll.admin, who, Stage.OFFER)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        out = await service.withdraw_candidate(ctx, who, WithdrawCreate(reason="Took another"))
    assert (out.stage, out.rejected_reason, out.left_stage, out.withdrawn_at) == (
        Stage.REJECTED,
        "Took another",
        Stage.OFFER,
        NOW,
    )
    assert out.withdrawn_by_id is not None
    for refused_move in (service.advance_candidate, service.move_back_candidate):
        with pytest.raises(Conflict):
            async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
                await refused_move(ctx, who)
    with pytest.raises(Conflict) as twice:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await service.reject_candidate(ctx, who, RejectCreate(reason="Also"))
    assert twice.value.code == "recruitment.cannot_reject"
    with pytest.raises(Conflict) as joining:
        await join(company_engine, tenant, payroll.admin, who)
    assert joining.value.code == "recruitment.not_verified"
    assert "withdrawn" in joining.value.detail
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        back = await service.reopen_candidate(ctx, who)
    assert (back.stage, back.rejected_reason, back.left_stage, back.withdrawn_at) == (
        Stage.OFFER,
        None,
        None,
        None,
    )
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        rejected = await service.reject_candidate(ctx, who, RejectCreate(reason="No show"))
    assert (rejected.left_stage, rejected.withdrawn_at) == (Stage.OFFER, None)
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        history = await queries.candidate(ctx, who)
    assert [(e.from_stage, e.to_stage) for e in history.events][-3:] == [
        ("offer", "withdrawn"),
        ("withdrawn", "offer"),
        ("offer", "rejected"),
    ]
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        assert (await service.reopen_candidate(ctx, who)).stage is Stage.OFFER


async def test_the_board_shows_how_long_a_candidate_has_been_in_the_stage(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    who = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    later = NOW + timedelta(days=3)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, later)) as ctx:
        moved = await service.advance_candidate(ctx, who)
    assert moved.stage_since == later
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        await service.close_opening(ctx, job)
    with pytest.raises(Conflict):
        async with transaction(
            company_engine, ctx_for(tenant, payroll.admin, later + timedelta(days=1))
        ) as ctx:
            await service.advance_candidate(ctx, who)
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        [listed] = await queries.candidates(ctx, CandidateFilter())
    assert (listed.stage, listed.stage_since, listed.applied_at) == (Stage.SCREENED, later, NOW)


async def test_moving_back_and_withdrawing_need_the_capability(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    job = await opening(company_engine, tenant, payroll.admin)
    who = await candidate(company_engine, tenant, payroll.admin, job, "Ravi Naidu")
    async with transaction(company_engine, ctx_for(tenant, payroll.asha, NOW)) as ctx:
        with pytest.raises(Forbidden):
            await service.move_back_candidate(ctx, who)
        with pytest.raises(Forbidden):
            await service.withdraw_candidate(ctx, who, WithdrawCreate(reason="x"))
