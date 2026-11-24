from dataclasses import replace
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID, uuid7

import pytest
from sqlalchemy import Engine, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, hire
from tests.conftest import provision
from tests.permissions.conftest import person
from tests.privacy.conftest import NOW, Team
from titlecrm.core.context import Impersonation, RequestContext
from titlecrm.core.crypto import seal
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, Problem
from titlecrm.modules.attendance import privacy as attendance_privacy
from titlecrm.modules.attendance.models import Punch, PunchSource
from titlecrm.modules.attendance.rules import Direction
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.privacy import queries, service
from titlecrm.modules.privacy.loading import may_reveal, sees_all
from titlecrm.modules.privacy.models import DataRequest
from titlecrm.modules.privacy.rules import Decision, RequestKind, RequestStatus
from titlecrm.modules.privacy.schemas import (
    ProcessCreate,
    RequestCreate,
    RequestFilter,
)
from titlecrm.modules.staff import service as staff_service
from titlecrm.modules.staff.models import StaffMember, StaffPay
from titlecrm.modules.staff.rules import EmploymentStatus

pytestmark = pytest.mark.usefixtures("keys")


async def file(
    engine: AsyncEngine, team: Team, who: Someone, kind: RequestKind, **body: Any
) -> UUID:
    async with transaction(engine, team.ctx(who)) as ctx:
        return (await service.file_request(ctx, RequestCreate(kind=kind, **body))).id


async def process(
    engine: AsyncEngine,
    team: Team,
    request: UUID,
    body: ProcessCreate | None = None,
    ctx: RequestContext | None = None,
) -> Any:
    async with transaction(engine, ctx or team.ctx(team.admin)) as scoped:
        return await service.process_request(scoped, request, body or ProcessCreate())


def present[T](value: T | None) -> T:
    assert value is not None
    return value


async def give_pay(engine: AsyncEngine, team: Team, who: Someone) -> None:
    async with transaction(engine, team.ctx(team.admin)) as ctx:
        row_id = uuid7()
        ctx.db.add(
            StaffPay(
                id=row_id,
                tenant_id=team.tenant,
                staff_member_id=who.member,
                pan_encrypted=await seal(
                    ctx, "ABCDE1234F", "staff_pay_details", "pan_encrypted", row_id
                ),
                bank_ifsc="HDFC0001234",
                bank_account_name="Asha Rao",
                ctc_effective_on=date(2025, 1, 1),
            )
        )


async def punch(engine: AsyncEngine, team: Team, who: Someone) -> None:
    async with transaction(engine, team.ctx(who)) as ctx:
        ctx.db.add(
            Punch(
                tenant_id=team.tenant,
                staff_member_id=who.member,
                direction=Direction.IN,
                punched_at=NOW,
                work_on=NOW.date(),
                source=PunchSource.APP,
            )
        )


def rate(owner: Engine, team: Team, rated: Someone, rater: Someone) -> None:
    tenant, client, product, order = team.tenant, uuid7(), uuid7(), uuid7()
    with owner.begin() as db:
        db.execute(
            text("INSERT INTO clients (id, tenant_id, code, name) VALUES (:i, :t, 'ABC', 'A')"),
            {"i": client, "t": tenant},
        )
        db.execute(
            text("INSERT INTO products (id, tenant_id, code, name) VALUES (:i, :t, 'PRO', 'P')"),
            {"i": product, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO orders (id, tenant_id, number, client_id, product_id, tier,"
                " status_code, property_street, property_city, property_state, received_at,"
                " promise_hours, turnaround_hours, due_at, fee, fee_breakdown)"
                " VALUES (:i, :t, 'ORD-1', :c, :p, 'standard', 'search', '1 Main', 'Austin', 'TX',"
                " now(), 24, 24, now(), 30, '{}')"
            ),
            {"i": order, "t": tenant, "c": client, "p": product},
        )
        db.execute(
            text(
                "INSERT INTO order_ratings (id, tenant_id, order_id, stage, rated_id, rater_id,"
                " accuracy, completeness, format, score, overall, defect, rated_at) VALUES"
                " (:i, :t, :o, 'search', :rated, :rater, 5, 4, 4, 4, 4.33, false, now())"
            ),
            {
                "i": uuid7(),
                "t": tenant,
                "o": order,
                "rated": rated.account,
                "rater": rater.account,
            },
        )


async def leave(engine: AsyncEngine, team: Team, who: Someone, left_on: date) -> None:
    async with transaction(engine, team.ctx(team.admin)) as ctx:
        row = await ctx.db.get(StaffMember, who.member)
        assert row is not None
        row.employment_status = EmploymentStatus.LEFT
        row.left_on = left_on
        account = await ctx.db.get(Account, who.account)
        assert account is not None
        account.status = AccountStatus.DISABLED


async def test_a_person_files_an_access_request_about_themselves(
    company_engine: AsyncEngine, team: Team
) -> None:
    async with transaction(company_engine, team.ctx(team.first)) as ctx:
        made = await service.file_request(ctx, RequestCreate(kind=RequestKind.ACCESS, note="Hi"))
    assert (made.status, made.subject_account_id, made.subject_staff_member_id) == (
        RequestStatus.OPEN,
        team.first.account,
        team.first.member,
    )
    assert made.requested_by_id == team.first.account


async def test_a_person_cannot_file_about_someone_else_but_an_admin_can(
    company_engine: AsyncEngine, team: Team
) -> None:
    async with transaction(company_engine, team.ctx(team.first)) as ctx:
        with pytest.raises(Forbidden) as refused:
            await service.file_request(
                ctx,
                RequestCreate(kind=RequestKind.ACCESS, subject_account_id=team.second.account),
            )
        assert refused.value.code == "privacy.only_your_own"
        with pytest.raises(Forbidden):
            await service.file_request(
                ctx,
                RequestCreate(kind=RequestKind.ACCESS, subject_staff_member_id=team.second.member),
            )
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        made = await service.file_request(
            ctx, RequestCreate(kind=RequestKind.ACCESS, subject_staff_member_id=team.second.member)
        )
    assert (made.subject_account_id, made.requested_by_id) == (
        team.second.account,
        team.admin.account,
    )
    assert made.subject_name is not None


async def test_the_same_request_cannot_be_open_twice_and_corrections_need_changes(
    company_engine: AsyncEngine, team: Team
) -> None:
    await file(company_engine, team, team.first, RequestKind.ERASURE)
    with pytest.raises(Conflict) as again:
        await file(company_engine, team, team.first, RequestKind.ERASURE)
    assert again.value.code == "privacy.already_open"
    with pytest.raises(Problem) as empty:
        await file(company_engine, team, team.first, RequestKind.CORRECTION, changes={})
    assert empty.value.code == "privacy.nothing_to_correct"
    with pytest.raises(Problem) as stray:
        await file(
            company_engine, team, team.first, RequestKind.ACCESS, changes={"full_name": "New Name"}
        )
    assert stray.value.code == "privacy.changes_only_for_corrections"
    made = await file(company_engine, team, team.second, RequestKind.ERASURE, changes={})
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        stored = await ctx.db.get(DataRequest, made)
    assert stored is not None
    assert stored.changes is None


async def test_a_subject_in_another_company_is_not_found(
    company_engine: AsyncEngine, team: Team
) -> None:
    other = await provision(company_engine)
    stranger = await hire(company_engine, other)
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(NotFound):
            await service.file_request(
                ctx,
                RequestCreate(kind=RequestKind.ACCESS, subject_account_id=stranger.account),
            )
        with pytest.raises(NotFound):
            await service.file_request(
                ctx,
                RequestCreate(kind=RequestKind.ACCESS, subject_staff_member_id=stranger.member),
            )


async def test_people_see_their_own_requests_and_admins_see_all(
    company_engine: AsyncEngine, team: Team
) -> None:
    mine = await file(company_engine, team, team.first, RequestKind.ACCESS)
    theirs = await file(company_engine, team, team.second, RequestKind.ACCESS)
    async with transaction(company_engine, team.ctx(team.first), read_only=True) as ctx:
        seen = await queries.requests(ctx, RequestFilter())
        assert [row.id for row in seen] == [mine]
        with pytest.raises(NotFound):
            await queries.request(ctx, theirs)
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        everything = await queries.requests(ctx, RequestFilter())
        assert {row.id for row in everything} == {mine, theirs}
        (newest,) = await queries.requests(ctx, RequestFilter(limit=1))
        cursor = RequestFilter(before_at=newest.filed_at, before_id=newest.id)
        assert [row.id for row in await queries.requests(ctx, cursor)] == [
            row.id for row in everything[1:]
        ]
        done = await queries.requests(ctx, RequestFilter(status=RequestStatus.COMPLETED))
        assert done == []


async def test_a_person_can_withdraw_their_own_open_request_only(
    company_engine: AsyncEngine, team: Team
) -> None:
    mine = await file(company_engine, team, team.first, RequestKind.ACCESS)
    async with transaction(company_engine, team.ctx(team.second)) as ctx:
        with pytest.raises(NotFound):
            await service.cancel_request(ctx, mine)
    async with transaction(company_engine, team.ctx(team.first)) as ctx:
        assert (await service.cancel_request(ctx, mine)).status is RequestStatus.CANCELLED
        with pytest.raises(Conflict):
            await service.cancel_request(ctx, mine)
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(Conflict):
            await service.process_request(ctx, mine, ProcessCreate())


async def test_only_an_admin_processes_requests(company_engine: AsyncEngine, team: Team) -> None:
    mine = await file(company_engine, team, team.first, RequestKind.ACCESS)
    with pytest.raises(Forbidden):
        await process(company_engine, team, mine, ctx=team.ctx(team.first))


async def test_access_exports_only_that_persons_data_across_modules(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    await give_pay(company_engine, team, team.first)
    await punch(company_engine, team, team.first)
    await punch(company_engine, team, team.second)
    rate(owner, team, team.first, team.second)
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    done = await process(company_engine, team, request)
    assert done.request.status is RequestStatus.COMPLETED
    sections = done.export.sections
    assert set(sections) == {"account", "activity", "quality", "staff", "attendance"}
    assert sections["account"]["account"]["id"] == str(team.first.account)
    assert sections["staff"]["record"]["id"] == str(team.first.member)
    assert len(sections["attendance"]["punches"]) == 1
    assert [row["number"] for row in sections["quality"]["ratings_received"]] == ["ORD-1"]
    text_form = str(sections)
    for other in (team.second, team.admin):
        assert str(other.account) not in text_form.replace(str(team.first.account), "")
        assert str(other.member) not in text_form


async def test_the_second_persons_export_holds_none_of_the_firsts(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    await punch(company_engine, team, team.first)
    rate(owner, team, team.first, team.second)
    request = await file(company_engine, team, team.second, RequestKind.ACCESS)
    done = await process(company_engine, team, request)
    sections = done.export.sections
    assert sections["attendance"]["punches"] == []
    assert sections["quality"]["ratings_received"] == []
    assert str(team.first.account) not in str(sections)
    assert str(team.first.member) not in str(sections)


async def test_sealed_values_stay_withheld_without_a_step_up_and_open_with_one(
    company_engine: AsyncEngine, team: Team
) -> None:
    await give_pay(company_engine, team, team.first)
    first = await file(company_engine, team, team.first, RequestKind.ACCESS)
    plain = (await process(company_engine, team, first)).export
    assert plain.sealed_values_included is False
    assert "ABCDE1234F" not in str(plain.sections)
    assert plain.sections["staff"]["pay"]["on_file"]["pan"] is True
    assert plain.sections["staff"]["pay"]["annual_ctc"] is None
    second = await file(company_engine, team, team.second, RequestKind.ACCESS)
    await give_pay(company_engine, team, team.second)
    again = await file(company_engine, team, team.first, RequestKind.ACCESS)
    assert again
    opened = (
        await process(company_engine, team, again, ctx=team.ctx(team.admin, step_up=True))
    ).export
    assert opened.sealed_values_included is True
    assert opened.sections["staff"]["pay"]["sealed_values"] == {"pan": "ABCDE1234F"}
    assert second


async def test_an_admin_without_pay_permission_never_gets_sealed_values(
    company_engine: AsyncEngine, team: Team
) -> None:
    await give_pay(company_engine, team, team.first)
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    ctx = team.ctx(team.admin, step_up=True)
    ctx = replace(ctx, capabilities=ctx.capabilities - {"people.pay.view"})
    async with transaction(company_engine, ctx) as scoped:
        done = await service.process_request(scoped, request, ProcessCreate())
    assert done.export is not None
    assert done.export.sealed_values_included is False
    assert "ABCDE1234F" not in str(done.export.sections)


async def test_the_subject_can_download_the_export_but_not_a_neighbour(
    company_engine: AsyncEngine, team: Team
) -> None:
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    async with transaction(company_engine, team.ctx(team.first), read_only=True) as ctx:
        with pytest.raises(Conflict):
            await queries.request_export(ctx, request)
    await process(company_engine, team, request)
    async with transaction(company_engine, team.ctx(team.first)) as ctx:
        got = await queries.request_export(ctx, request)
    assert got.sections["staff"]["record"]["id"] == str(team.first.member)
    assert got.sealed_values_included is False
    async with transaction(company_engine, team.ctx(team.second), read_only=True) as ctx:
        with pytest.raises(NotFound):
            await queries.request_export(ctx, request)


async def test_a_correction_updates_the_staff_record_and_the_account_name(
    company_engine: AsyncEngine, team: Team
) -> None:
    request = await file(
        company_engine,
        team,
        team.first,
        RequestKind.CORRECTION,
        changes={"full_name": "  Asha  Rao ", "phone_e164": "+919876543210", "address_note": None},
    )
    done = await process(company_engine, team, request)
    assert done.request.status is RequestStatus.COMPLETED
    assert done.request.result == {"corrected": ["address_note", "full_name", "phone_e164"]}
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        member = await ctx.db.get(StaffMember, team.first.member)
        account = await ctx.db.get(Account, team.first.account)
        other = await ctx.db.get(StaffMember, team.second.member)
    member = present(member)
    account = present(account)
    other = present(other)
    assert (member.full_name, member.phone_e164) == ("Asha Rao", "+919876543210")
    assert account.name == "Asha Rao"
    assert other.full_name != "Asha Rao"


async def test_an_invalid_correction_is_refused_and_leaves_the_request_open(
    company_engine: AsyncEngine, team: Team
) -> None:
    request = await file(
        company_engine,
        team,
        team.first,
        RequestKind.CORRECTION,
        changes={"phone_e164": "12345", "personal_email": "nope"},
    )
    with pytest.raises(Invalid) as bad:
        await process(company_engine, team, request)
    assert set(bad.value.fields) == {"phone_e164", "personal_email"}
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        assert (await queries.request(ctx, request)).status is RequestStatus.OPEN


async def test_an_admin_refuses_a_request_with_a_reason(
    company_engine: AsyncEngine, team: Team
) -> None:
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    with pytest.raises(Invalid) as silent:
        await process(company_engine, team, request, ProcessCreate(decision=Decision.REFUSE))
    assert silent.value.code == "privacy.reason_needed"
    done = await process(
        company_engine,
        team,
        request,
        ProcessCreate(decision=Decision.REFUSE, note="Not verified"),
    )
    assert (done.request.status, done.request.decision_note) == (
        RequestStatus.REFUSED,
        "Not verified",
    )
    assert done.export is None


async def test_nobody_processes_an_erasure_or_correction_of_their_own_data(
    company_engine: AsyncEngine, team: Team
) -> None:
    request = await file(company_engine, team, team.admin, RequestKind.ERASURE)
    with pytest.raises(Forbidden) as own:
        await process(company_engine, team, request)
    assert own.value.code == "permissions.own_request"
    mine = await file(company_engine, team, team.admin, RequestKind.ACCESS)
    assert (await process(company_engine, team, mine)).request.status is RequestStatus.COMPLETED


async def test_erasure_of_someone_still_employed_is_refused_with_reasons(
    company_engine: AsyncEngine, team: Team
) -> None:
    await give_pay(company_engine, team, team.first)
    request = await file(company_engine, team, team.first, RequestKind.ERASURE)
    done = await process(company_engine, team, request)
    assert done.request.status is RequestStatus.REFUSED
    assert done.request.result is not None
    assert done.request.result["anonymised"] == []
    parts = {item["part"]: item["reason"] for item in done.request.result["kept"]}
    assert {"contact_details", "employment_record", "pay_records", "sign_in_account"} <= set(parts)
    assert all(reason for reason in parts.values())
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        member = await ctx.db.get(StaffMember, team.first.member)
        account = await ctx.db.get(Account, team.first.account)
    member = present(member)
    account = present(account)
    assert member.full_name != "Erased person"
    assert account.status is AccountStatus.ACTIVE


async def test_erasure_of_a_leaver_inside_the_duty_anonymises_contact_but_keeps_payroll(
    company_engine: AsyncEngine, team: Team
) -> None:
    await give_pay(company_engine, team, team.first)
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        member = await ctx.db.get(StaffMember, team.first.member)
        assert member is not None
        member.phone_e164 = "+919876543210"
        member.personal_email = "asha@home.example"
        member.address_note = "12 Lake Road"
        member.born_on = date(1994, 3, 21)
    await leave(company_engine, team, team.first, date(2026, 6, 30))
    request = await file(
        company_engine,
        team,
        team.admin,
        RequestKind.ERASURE,
        subject_staff_member_id=team.first.member,
    )
    done = await process(company_engine, team, request, ctx=team.ctx(team.other_admin))
    assert done.request.status is RequestStatus.COMPLETED
    result = done.request.result
    assert result is not None
    assert result["anonymised"] == ["contact_details", "sign_in_account", "chat_messages"]
    kept = {item["part"]: item for item in result["kept"]}
    assert kept["pay_records"]["until"] == "2034-06-30"
    assert "2034-06-30" in kept["employment_record"]["reason"]
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        member = await ctx.db.get(StaffMember, team.first.member)
        account = await ctx.db.get(Account, team.first.account)
        pay = await ctx.db.scalar(
            select(StaffPay).where(StaffPay.staff_member_id == team.first.member)
        )
    member = present(member)
    account = present(account)
    pay = present(pay)
    assert (member.phone_e164, member.personal_email, member.address_note, member.born_on) == (
        None,
        None,
        None,
        None,
    )
    assert member.full_name.startswith("Person ")
    assert pay.pan_encrypted is not None
    assert account.name == "Erased person"
    assert account.email.endswith("@erased.invalid")
    assert account.password_hash is None


async def test_erasure_after_the_duty_anonymises_the_record_and_pay_identifiers(
    company_engine: AsyncEngine, team: Team
) -> None:
    await give_pay(company_engine, team, team.first)
    await leave(company_engine, team, team.first, date(2015, 6, 30))
    request = await file(
        company_engine,
        team,
        team.admin,
        RequestKind.ERASURE,
        subject_staff_member_id=team.first.member,
    )
    done = await process(company_engine, team, request, ctx=team.ctx(team.other_admin))
    assert done.request.status is RequestStatus.COMPLETED
    async with transaction(company_engine, team.ctx(team.admin), read_only=True) as ctx:
        member = await ctx.db.get(StaffMember, team.first.member)
        pay = await ctx.db.scalar(
            select(StaffPay).where(StaffPay.staff_member_id == team.first.member)
        )
        punches = await ctx.db.scalars(
            select(Punch).where(Punch.staff_member_id == team.first.member)
        )
    member = present(member)
    pay = present(pay)
    assert member.full_name == "Erased person"
    assert (pay.pan_encrypted, pay.bank_ifsc, pay.bank_account_name) == (None, None, None)
    assert list(punches) == []


async def test_erasing_an_account_removes_credentials_and_keeps_the_logs(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    with owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO passkeys (id, tenant_id, account_id, credential_id, public_key,"
                " sign_count, name) VALUES (:i, :t, :a, :c, :k, 0, 'Laptop')"
            ),
            {
                "i": uuid7(),
                "t": team.tenant,
                "a": team.second.account,
                "c": uuid7().bytes,
                "k": b"k",
            },
        )
        db.execute(
            text("UPDATE accounts SET status = 'disabled' WHERE id = :a"),
            {"a": team.second.account},
        )
        db.execute(
            text(
                "INSERT INTO security_events (id, tenant_id, account_id, kind, detail)"
                " VALUES (:i, :t, :a, 'sign_in.ok', '{}')"
            ),
            {"i": uuid7(), "t": team.tenant, "a": team.second.account},
        )
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        made = await service.file_request(
            ctx, RequestCreate(kind=RequestKind.ERASURE, subject_account_id=team.second.account)
        )
        assert made.subject_staff_member_id == team.second.member
    left_on = date(2015, 1, 1)
    await leave(company_engine, team, team.second, left_on)
    done = await process(company_engine, team, made.id)
    assert done.request.status is RequestStatus.COMPLETED
    with owner.connect() as db:
        keys = db.execute(
            text("SELECT count(*) FROM passkeys WHERE account_id = :a"), {"a": team.second.account}
        ).scalar_one()
        events = db.execute(
            text(
                "SELECT count(*) FROM security_events WHERE account_id = :a AND kind = 'sign_in.ok'"
            ),
            {"a": team.second.account},
        ).scalar_one()
    assert (keys, events) == (0, 1)


async def test_a_disabled_check_an_active_account_without_a_staff_record_is_kept(
    company_engine: AsyncEngine, team: Team
) -> None:
    lone = await person(company_engine, team.tenant)
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        made = await service.file_request(
            ctx, RequestCreate(kind=RequestKind.ERASURE, subject_account_id=lone)
        )
    done = await process(company_engine, team, made.id)
    assert done.request.status is RequestStatus.REFUSED
    assert done.request.result is not None
    assert any(item["part"] == "sign_in_account" for item in done.request.result["kept"])


async def test_every_step_is_audited_and_logged(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    await process(company_engine, team, request)
    with owner.connect() as db:
        audit = db.execute(
            text(
                "SELECT operation, command, actor_id, new_values ->> 'status' FROM audit_log"
                " WHERE table_name = 'data_requests' AND row_id = :r ORDER BY at, operation DESC"
            ),
            {"r": request},
        ).all()
        kinds = (
            db.execute(
                text(
                    "SELECT kind FROM security_events"
                    " WHERE tenant_id = :t AND kind LIKE 'privacy.%' ORDER BY created_at"
                ),
                {"t": team.tenant},
            )
            .scalars()
            .all()
        )
    assert [(row[0], row[1], row[3]) for row in audit] == [
        ("INSERT", "privacy.file", "open"),
        ("UPDATE", "privacy.process", "completed"),
    ]
    assert audit[1][2] == team.admin.account
    assert sorted(kinds) == sorted(
        ["privacy.request_filed", "privacy.exported", "privacy.request_completed"]
    )


async def test_the_database_keeps_requests_consistent(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    base = {
        "i": uuid7(),
        "t": team.tenant,
        "u": team.first.account,
        "m": team.first.member,
        "n": NOW,
    }
    with pytest.raises(IntegrityError, match="ck_data_requests_changes"), owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO data_requests (id, tenant_id, kind, status, subject_account_id,"
                " requested_by_id, filed_at) VALUES (:i, :t, 'correction', 'open', :u, :u, :n)"
            ),
            base,
        )
    with pytest.raises(IntegrityError, match="ck_data_requests_subject"), owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO data_requests (id, tenant_id, kind, status, requested_by_id,"
                " filed_at) VALUES (:i, :t, 'access', 'open', :u, :n)"
            ),
            base,
        )
    with pytest.raises(IntegrityError, match="ck_data_requests_decided_at"), owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO data_requests (id, tenant_id, kind, status, subject_account_id,"
                " requested_by_id, filed_at) VALUES (:i, :t, 'access', 'completed', :u, :u, :n)"
            ),
            base,
        )


async def test_a_manager_cannot_pair_one_account_with_another_persons_staff_record(
    company_engine: AsyncEngine, team: Team
) -> None:
    async with transaction(company_engine, team.ctx(team.admin)) as ctx:
        with pytest.raises(Invalid) as refused:
            await service.file_request(
                ctx,
                RequestCreate(
                    kind=RequestKind.ACCESS,
                    subject_account_id=team.first.account,
                    subject_staff_member_id=team.second.member,
                ),
            )
        assert refused.value.code == "privacy.subject_mismatch"
        made = await service.file_request(
            ctx,
            RequestCreate(
                kind=RequestKind.ACCESS,
                subject_account_id=team.first.account,
                subject_staff_member_id=team.first.member,
            ),
        )
    assert made.subject_staff_member_id == team.first.member


async def test_a_double_filed_request_hits_the_unique_index_and_answers_already_open(
    company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    await file(company_engine, team, team.first, RequestKind.ACCESS)
    with owner.begin() as db, pytest.raises(IntegrityError, match="uq_data_requests_open_subject"):
        db.execute(
            text(
                "INSERT INTO data_requests (id, tenant_id, kind, status, subject_account_id,"
                " subject_staff_member_id, requested_by_id, filed_at)"
                " SELECT gen_random_uuid(), tenant_id, kind, 'open', subject_account_id,"
                " subject_staff_member_id, requested_by_id, now() FROM data_requests"
                " WHERE subject_account_id = :a"
            ),
            {"a": team.first.account},
        )


async def test_a_support_session_gets_no_sealed_values_and_no_manager_view(
    company_engine: AsyncEngine, team: Team
) -> None:
    ctx = replace(
        team.ctx(team.admin, step_up=True),
        impersonation=Impersonation(uuid7(), uuid7(), "Support", "Looking into a stuck order"),
    )
    assert may_reveal(ctx) is False
    assert sees_all(ctx) is False


async def test_a_long_history_is_flagged_as_truncated_in_the_export(
    company_engine: AsyncEngine, team: Team, owner: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(attendance_privacy, "LIMIT", 1)
    await punch(company_engine, team, team.first)
    await punch(company_engine, team, team.first)
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    done = await process(company_engine, team, request)
    assert done.export.truncated == ["attendance.punches"]
    assert len(done.export.sections["attendance"]["punches"]) == 1
    assert "truncated" not in done.export.sections["attendance"]


async def test_a_complete_export_is_not_flagged(company_engine: AsyncEngine, team: Team) -> None:
    request = await file(company_engine, team, team.first, RequestKind.ACCESS)
    done = await process(company_engine, team, request)
    assert done.export.truncated == []


async def test_an_erased_person_cannot_be_reactivated(
    company_engine: AsyncEngine, team: Team
) -> None:
    await leave(company_engine, team, team.first, date(2015, 6, 30))
    request = await file(
        company_engine,
        team,
        team.admin,
        RequestKind.ERASURE,
        subject_staff_member_id=team.first.member,
    )
    await process(company_engine, team, request, ctx=team.ctx(team.other_admin))
    with pytest.raises(Conflict) as refused:
        async with transaction(company_engine, team.ctx(team.admin)) as ctx:
            await staff_service.reactivate(ctx, team.first.member)
    assert refused.value.code == "auth.account_erased"


async def test_the_duty_ends_by_the_staff_calendar_not_the_utc_one(
    company_engine: AsyncEngine, team: Team
) -> None:
    await leave(company_engine, team, team.first, date(2018, 10, 14))
    request = await file(
        company_engine,
        team,
        team.admin,
        RequestKind.ERASURE,
        subject_staff_member_id=team.first.member,
    )
    late = replace(team.ctx(team.other_admin), now=datetime(2026, 10, 14, 20, 0, tzinfo=UTC))
    done = await process(company_engine, team, request, ctx=late)
    assert "employment_record" in done.request.result["anonymised"]
