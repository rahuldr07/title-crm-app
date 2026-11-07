from datetime import UTC, datetime
from uuid import uuid7

from pytest_alembic import MigrationContext
from sqlalchemy import Engine, text

from tests.architecture.test_catalog import scoped

WITHDREW_AT = datetime(2026, 10, 14, 6, tzinfo=UTC)


def test_0056_turns_a_withdrawn_stage_into_a_flag_and_dates_the_last_run_of_open_loans(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0055")
    tenant, who, member, job, run = uuid7(), uuid7(), uuid7(), uuid7(), uuid7()
    gone, out, paused, asked = uuid7(), uuid7(), uuid7(), uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO accounts (id, tenant_id, email, name, status)"
                " VALUES (:id, :t, 'a@acme.example', 'Asha', 'active')"
            ),
            {"id": who, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO staff_members (id, tenant_id, full_name, origin, joined_on)"
                " VALUES (:id, :t, 'Asha Rao', 'added', '2025-01-01')"
            ),
            {"id": member, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO recruit_openings (id, tenant_id, title, seats, employment_type,"
                " reason, status, opened_at) VALUES (:id, :t, 'Searcher', 1, 'full_time',"
                " 'Backlog', 'open', now())"
            ),
            {"id": job, "t": tenant},
        )
        for candidate, stage in ((gone, "withdrawn"), (out, "rejected")):
            db.execute(
                text(
                    "INSERT INTO recruit_candidates (id, tenant_id, opening_id, full_name,"
                    " experience_years, source, note, stage, rejected_reason, left_stage,"
                    " applied_at) VALUES (:id, :t, :job, 'Ravi', 2, 'Naukri', '', :stage,"
                    " 'Took another', 'offer', '2026-10-01T00:00:00Z')"
                ),
                {"id": candidate, "t": tenant, "job": job, "stage": stage},
            )
        db.execute(
            text(
                "INSERT INTO recruit_events (id, tenant_id, candidate_id, from_stage, to_stage,"
                " actor_id, note, occurred_at) VALUES (:id, :t, :c, 'offer', 'withdrawn', :who,"
                " 'Took another', :at)"
            ),
            {"id": uuid7(), "t": tenant, "c": gone, "who": who, "at": WITHDREW_AT},
        )
        db.execute(
            text(
                "INSERT INTO payroll_runs (id, tenant_id, period_month, status)"
                " VALUES (:id, :t, '2026-11', 'draft')"
            ),
            {"id": run, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO payroll_payslips (id, tenant_id, run_id, staff_member_id,"
                " period_month, lop_days, gross, total_deductions, reimbursed, net_pay, tds,"
                " employer_cost, esi_covered, esi_period_start, inputs, outputs, statutory,"
                " occurred_at) VALUES (:id, :t, :run, :m, '2026-11', 0, 100, 0, 0, 100, 0, 100,"
                " false, '2026-10-01', '{}', '{}', '{}', now())"
            ),
            {"id": uuid7(), "t": tenant, "run": run, "m": member},
        )
        db.execute(
            text(
                "UPDATE payroll_runs SET status = 'approved', approved_at = now(),"
                " approved_by_id = :who, totals = '{}' WHERE id = :id"
            ),
            {"id": run, "who": who},
        )
        for loan, kind, status, taken in (
            (paused, "loan", "paused", "2026-09-20"),
            (asked, "advance", "requested", None),
        ):
            db.execute(
                text(
                    "INSERT INTO loans (id, tenant_id, staff_member_id, kind, amount, emi, note,"
                    " status, requested_at, taken_on) VALUES (:id, :t, :m, :kind, 1000, 500,"
                    " 'Rent', :status, now(), :taken)"
                ),
                {
                    "id": loan,
                    "t": tenant,
                    "m": member,
                    "kind": kind,
                    "status": status,
                    "taken": taken,
                },
            )
    alembic_runner.migrate_up_to("0056")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        candidates = db.execute(
            text(
                "SELECT id, stage, left_stage, rejected_reason, withdrawn_at, withdrawn_by_id"
                " FROM recruit_candidates"
            )
        ).all()
        loans = dict(db.execute(text("SELECT id, last_run_period FROM loans")).tuples().all())
    shown = {row[0]: tuple(row[1:]) for row in candidates}
    assert shown == {
        gone: ("rejected", "offer", "Took another", WITHDREW_AT, who),
        out: ("rejected", "offer", "Took another", None, None),
    }
    assert loans == {paused: "2026-11", asked: None}
    alembic_runner.migrate_down_one()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        stages = dict(db.execute(text("SELECT id, stage FROM recruit_candidates")).tuples().all())
    assert stages == {gone: "withdrawn", out: "rejected"}
