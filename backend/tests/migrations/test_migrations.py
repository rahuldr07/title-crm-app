import io
import json
import subprocess
import sys
from datetime import UTC, datetime
from importlib import import_module
from pathlib import Path
from uuid import UUID, uuid7

import procrastinate
from alembic import command
from alembic.script import ScriptDirectory
from pytest_alembic import MigrationContext
from pytest_alembic.tests import (
    test_model_definitions_match_ddl,
    test_single_head_revision,
    test_up_down_consistency,
    test_upgrade,
)
from sqlalchemy import Connection, Engine, text

from tests.architecture.test_catalog import scoped
from tests.conftest import migration_config
from titlecrm.core.database import SCHEMA_REVISION

VENDORED = {"0003"}
EXCLUDED = {
    "0094": ("constraint-missing-not-valid",),
    "0093": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0092": ("constraint-missing-not-valid",),
    "0091": (
        "constraint-missing-not-valid",
        "disallowed-unique-constraint",
    ),
    "0090": ("constraint-missing-not-valid",),
    "0087": ("constraint-missing-not-valid",),
    "0085": ("constraint-missing-not-valid",),
    "0083": ("require-concurrent-index-creation", "require-concurrent-index-deletion"),
    "0081": ("require-concurrent-index-creation", "require-concurrent-index-deletion"),
    "0080": ("constraint-missing-not-valid",),
    "0079": ("require-concurrent-index-creation", "require-concurrent-index-deletion"),
    "0077": ("require-concurrent-index-creation", "require-concurrent-index-deletion"),
    "0068": ("require-concurrent-index-creation",),
    "0064": ("constraint-missing-not-valid",),
    "0063": ("constraint-missing-not-valid",),
    "0062": (
        "ban-drop-column",
        "constraint-missing-not-valid",
        "require-concurrent-index-creation",
        "require-concurrent-index-deletion",
    ),
    "0060": ("require-concurrent-index-creation", "require-concurrent-index-deletion"),
    "0058": (
        "ban-drop-column",
        "ban-drop-table",
        "constraint-missing-not-valid",
        "disallowed-unique-constraint",
        "require-concurrent-index-deletion",
    ),
    "0056": ("constraint-missing-not-valid",),
    "0055": ("constraint-missing-not-valid", "adding-foreign-key-constraint"),
    "0054": ("constraint-missing-not-valid",),
    "0053": ("require-concurrent-index-creation",),
    "0051": ("constraint-missing-not-valid",),
    "0050": ("require-concurrent-index-creation",),
    "0048": (
        "constraint-missing-not-valid",
        "adding-foreign-key-constraint",
        "require-concurrent-index-creation",
    ),
    "0047": ("require-concurrent-index-creation",),
    "0046": ("constraint-missing-not-valid",),
    "0044": ("constraint-missing-not-valid", "adding-foreign-key-constraint"),
    "0010": ("constraint-missing-not-valid",),
    "0011": ("require-concurrent-index-creation",),
    "0012": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0014": ("constraint-missing-not-valid",),
    "0021": ("constraint-missing-not-valid",),
    "0016": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0015": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0020": ("constraint-missing-not-valid",),
    "0022": ("require-concurrent-index-creation",),
    "0023": ("constraint-missing-not-valid", "adding-foreign-key-constraint"),
    "0024": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0030": (
        "constraint-missing-not-valid",
        "require-concurrent-index-creation",
        "adding-foreign-key-constraint",
        "prefer-robust-stmts",
    ),
    "0035": (
        "constraint-missing-not-valid",
        "require-concurrent-index-creation",
        "prefer-robust-stmts",
    ),
    "0031": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0025": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0028": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0034": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0041": ("require-concurrent-index-creation",),
    "0033": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
    "0040": ("constraint-missing-not-valid", "require-concurrent-index-creation"),
}

__all__ = [
    "test_model_definitions_match_ddl",
    "test_single_head_revision",
    "test_up_down_consistency",
    "test_upgrade",
]


def offline_sql(start: str, end: str) -> str:
    config = migration_config()
    config.output_buffer = io.StringIO()
    command.upgrade(config, f"{start}:{end}", sql=True)
    statements = config.output_buffer.getvalue().split(";\n")
    return ";\n".join(s for s in statements if "alembic_version" not in s)


def test_every_migration_passes_squawk(tmp_path: Path) -> None:
    scripts = ScriptDirectory.from_config(migration_config())
    groups: dict[tuple[str, ...], list[Path]] = {}
    for revision in scripts.walk_revisions():
        if revision.revision in VENDORED:
            continue
        down = revision.down_revision
        start = down if isinstance(down, str) else "base"
        script = tmp_path / f"{revision.revision}.sql"
        script.write_text(offline_sql(start, revision.revision))
        groups.setdefault(EXCLUDED.get(revision.revision, ()), []).append(script)
    squawk = Path(sys.executable).parent / "squawk"
    for rules, files in groups.items():
        excluded = [f"--exclude={rule}" for rule in rules]
        result = subprocess.run(
            [squawk, *excluded, *files], capture_output=True, text=True, check=False
        )
        assert result.returncode == 0, result.stdout + result.stderr


def test_the_vendored_job_schema_matches_the_installed_procrastinate() -> None:
    installed = (Path(procrastinate.__file__).parent / "sql" / "schema.sql").read_text()
    vendored = (
        Path(__file__).parents[2] / "migrations" / "sql" / "procrastinate_3_9_0.sql"
    ).read_text()
    assert [line for line in vendored.splitlines() if line] == [
        stripped for line in installed.splitlines() if (stripped := strip_comment(line))
    ]


def strip_comment(line: str) -> str:
    kept: list[str] = []
    quoted = False
    for index, character in enumerate(line):
        if character == "'":
            quoted = not quoted
        if not quoted and line.startswith("--", index):
            break
        kept.append(character)
    return "".join(kept).rstrip()


def test_the_code_expects_the_latest_revision() -> None:
    assert ScriptDirectory.from_config(migration_config()).get_current_head() == SCHEMA_REVISION


def test_0012_downgrade_keeps_one_authenticator_per_account(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0012")
    tenant, who, admin, kept, dropped = (uuid7() for _ in range(5))
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        for account in (who, admin):
            db.execute(
                text(
                    "INSERT INTO accounts (id, tenant_id, email, name, status)"
                    " VALUES (:id, :t, :email, 'Asha', 'active')"
                ),
                {"id": account, "t": tenant, "email": f"{account.hex}@acme.example"},
            )
        db.execute(
            text(
                "INSERT INTO totp_credentials (id, tenant_id, account_id, seed, confirmed_at)"
                " VALUES (:kept, :t, :who, :seed, now()), (:dropped, :t, :who, :seed, NULL)"
            ),
            {"kept": kept, "dropped": dropped, "t": tenant, "who": who, "seed": b"sealed"},
        )
        db.execute(
            text(
                "INSERT INTO second_factor_resets (id, tenant_id, account_id, requested_by,"
                " identity_check, code_hash, needs_approval, expires_at)"
                " VALUES (:id, :t, :who, :admin, 'Video call', 'hash', false, now())"
            ),
            {"id": uuid7(), "t": tenant, "who": who, "admin": admin},
        )
        db.execute(
            text(
                "INSERT INTO account_links (id, tenant_id, account_id, purpose, token_hash,"
                " expires_at) VALUES (:id, :t, :who, 'second_factor_reset', :hash, now())"
            ),
            {"id": uuid7(), "t": tenant, "who": who, "hash": b"hash"},
        )
        db.execute(
            text(
                "INSERT INTO auth_emails (id, tenant_id, account_id, kind, to_address, subject,"
                " body) VALUES (:id, :t, :who, 'second_factors_changed', 'a@acme.example',"
                " 'Changed', 'Body')"
            ),
            {"id": uuid7(), "t": tenant, "who": who},
        )
    alembic_runner.migrate_down_one()
    with alembic_engine.connect() as db:
        seeds = db.execute(
            text("SELECT id FROM totp_credentials WHERE account_id = :who"), {"who": who}
        ).scalars()
        left = db.execute(
            text(
                "SELECT (SELECT count(*) FROM account_links), (SELECT count(*) FROM auth_emails),"
                " to_regclass('second_factor_resets') IS NULL,"
                " EXISTS (SELECT FROM pg_constraint"
                " WHERE conname = 'uq_totp_credentials_tenant_id_account_id')"
            )
        ).one()
        assert (list(seeds), tuple(left)) == ([kept], (0, 0, True, True))


def test_the_platform_refusal_keeps_the_deletion_rules() -> None:
    review = import_module("migrations.versions.0041_security_review")
    body = review.status_body()
    assert "is_platform" in body
    assert "deletion_confirmed_at" in body
    assert "cannot be reactivated" in body


def test_0045_gives_the_own_keys_to_every_existing_holder_of_move_and_rate(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0044")
    tenant, who = uuid7(), uuid7()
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
                "INSERT INTO grants (id, tenant_id, capability, effect, account_id) VALUES"
                " (:a, :t, 'orders.move', 'allow', :who), (:b, :t, 'quality.rate', 'allow', :who)"
            ),
            {"a": uuid7(), "b": uuid7(), "t": tenant, "who": who},
        )
    alembic_runner.migrate_up_to("0045")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        held = db.scalars(
            text("SELECT capability FROM grants WHERE account_id = :who ORDER BY 1"), {"who": who}
        ).all()
    assert held == ["orders.move", "orders.move.own", "quality.rate", "quality.rate.own"]


def test_0046_names_its_checks_as_the_models_do(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0046")
    with alembic_engine.begin() as db:
        names = set(
            db.scalars(
                text(
                    "SELECT conname FROM pg_constraint WHERE contype = 'c' AND"
                    " conrelid::regclass::text IN ('order_parties', 'order_notes', 'order_costs')"
                )
            )
        )
    assert names == {
        "ck_order_parties_role",
        "ck_order_notes_body",
        "ck_order_notes_visibility",
        "ck_order_costs_amount",
    }


def test_0058_keeps_the_first_pipeline_department_and_drops_rules_that_named_a_place(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0057")
    tenant, who, member, typing, search, sales = (uuid7() for _ in range(6))
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("DELETE FROM departments WHERE tenant_id = :t"), {"t": tenant})
        db.execute(
            text(
                "INSERT INTO accounts (id, tenant_id, email, name, status)"
                " VALUES (:id, :t, 'asha@acme.example', 'Asha', 'active')"
            ),
            {"id": who, "t": tenant},
        )
        for department, code, position in ((typing, "typing", 3), (search, "search", 1)):
            db.execute(
                text(
                    "INSERT INTO departments (id, tenant_id, code, name, pipeline_position)"
                    " VALUES (:id, :t, :code, :code, :position)"
                ),
                {"id": department, "t": tenant, "code": code, "position": position},
            )
        db.execute(
            text(
                "INSERT INTO departments (id, tenant_id, code, name)"
                " VALUES (:id, :t, 'sales', 'Sales')"
            ),
            {"id": sales, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO staff_members (id, tenant_id, account_id, full_name, origin,"
                " joined_on) VALUES (:id, :t, :who, 'Asha', 'added', '2024-01-01')"
            ),
            {"id": member, "t": tenant, "who": who},
        )
        for department in (sales, typing, search):
            db.execute(
                text(
                    "INSERT INTO staff_departments (id, tenant_id, staff_member_id, department_id)"
                    " VALUES (:id, :t, :member, :department)"
                ),
                {"id": uuid7(), "t": tenant, "member": member, "department": department},
            )
            db.execute(
                text(
                    "INSERT INTO department_members (id, tenant_id, account_id, department_id)"
                    " VALUES (:id, :t, :who, :department)"
                ),
                {"id": uuid7(), "t": tenant, "who": who, "department": department},
            )
        for position, (name, kind, stage, state) in enumerate(
            (
                ("Prefer", "prefer", "search", None),
                ("Place only", "block", None, "NY"),
                ("Place and stage", "block", "search", "NY"),
                ("Stage", "cover", "search", None),
            ),
            start=1,
        ):
            db.execute(
                text(
                    "INSERT INTO assignment_rules (id, tenant_id, name, kind, position, stage,"
                    " state) VALUES (:id, :t, :name, :kind, :position, :stage, :state)"
                ),
                {
                    "id": uuid7(),
                    "t": tenant,
                    "name": name,
                    "kind": kind,
                    "position": position,
                    "stage": stage,
                    "state": state,
                },
            )
    alembic_runner.migrate_up_one()
    with alembic_engine.connect() as db:
        scoped(db, tenant)
        held = db.execute(text("SELECT department_id FROM staff_departments")).scalars().all()
        mirrored = db.execute(text("SELECT department_id FROM department_members")).scalars().all()
        rules = db.execute(text("SELECT name, enabled FROM assignment_rules ORDER BY name")).all()
    assert (held, mirrored) == ([search], [search])
    assert [tuple(r) for r in rules] == [("Place and stage", False), ("Stage", True)]
    alembic_runner.migrate_down_one()
    with alembic_engine.connect() as db:
        scoped(db, tenant)
        again = db.execute(text("SELECT name, position FROM assignment_rules ORDER BY name")).all()
    assert [tuple(r) for r in again] == [("Place and stage", 1), ("Stage", 2)]


OLD_TEMPLATES: dict[str, dict[str, str]] = {"processor": {}, "qc": {"quality.view": "department"}}


def _views(db: Connection, tenant: UUID) -> dict[str, tuple[str, int]]:
    rows = db.execute(
        text(
            "SELECT r.name, g.scope, r.template_version FROM roles r JOIN role_grants g"
            " ON g.role_id = r.id WHERE r.tenant_id = :t AND g.permission = 'orders.view'"
        ),
        {"t": tenant},
    )
    return {name: (scope, version) for name, scope, version in rows.tuples()}


def test_0061_lets_staff_follow_every_order_and_leaves_customised_roles_alone(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0060")
    tenant = uuid7()
    roles: dict[str, tuple[str, dict[str, str]]] = {
        "Checkers": ("qc", {"quality.view": "department"}),
        "Wider": ("processor", {"clients.view": "company"}),
    }
    work = {"orders.view": "own", "orders.work": "own", "orders.move": "own", "quality.rate": "own"}
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        for key, extra in OLD_TEMPLATES.items():
            db.execute(
                text("UPDATE role_templates SET version = 1, grants = :g WHERE key = :k"),
                {"g": json.dumps({**work, **extra}), "k": key},
            )
        db.execute(text("SELECT install_default_roles(:t)"), {"t": tenant})
        for name, (template, extra) in roles.items():
            role = uuid7()
            db.execute(
                text(
                    "INSERT INTO roles (id, tenant_id, name, template_key, template_version)"
                    " VALUES (:id, :t, :name, :template, 1)"
                ),
                {"id": role, "t": tenant, "name": name, "template": template},
            )
            for permission, scope in {**work, **extra}.items():
                db.execute(
                    text(
                        "INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)"
                        " VALUES (gen_random_uuid(), :t, :r, :p, :s)"
                    ),
                    {"t": tenant, "r": role, "p": permission, "s": scope},
                )
        before = _views(db, tenant)
    alembic_runner.migrate_up_to("0061")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        after = _views(db, tenant)
        found = db.execute(
            text("SELECT key, version FROM role_templates WHERE key IN ('processor', 'qc')")
        )
        templates = {str(row.key): int(row.version) for row in found}
    alembic_runner.migrate_down_to("0060")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        undone = _views(db, tenant)
    assert before["Staff"] == before["Checkers"] == before["Wider"] == ("own", 1)
    assert after["Staff"] == after["Checkers"] == ("company", 2)
    assert after["Wider"] == ("own", 1)
    assert after["Lead"] == before["Lead"]
    assert templates == {"processor": 2, "qc": 2}
    assert undone == before


def test_0062_adds_work_marks_and_their_event_kinds(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0062")
    with alembic_engine.begin() as db:
        assert db.scalar(
            text(
                "SELECT count(*) FROM information_schema.columns"
                " WHERE table_name = 'order_stages' AND column_name = 'working_since'"
            )
        )
        assert db.scalar(text("SELECT to_regclass('uq_order_stages_working')")) is not None
        kinds = db.scalar(
            text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = :n"),
            {"n": "ck_order_events_kind"},
        )
        assert "work_started" in kinds
        assert "work_stopped" in kinds
    alembic_runner.migrate_down_to("0061")
    with alembic_engine.begin() as db:
        assert db.scalar(text("SELECT to_regclass('uq_order_stages_working')")) is None
        kinds = db.scalar(
            text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = :n"),
            {"n": "ck_order_events_kind"},
        )
        assert "work_started" not in kinds


def test_0063_seeds_existing_companies(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0062")
    tenant = uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("SELECT install_workflow_defaults(:t)"), {"t": tenant})
        db.execute(text("SELECT install_staff_defaults(:t)"), {"t": tenant})
    alembic_runner.migrate_up_to("0063")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        holders = db.scalar(
            text("SELECT count(*) FROM waiting_rules WHERE tenant_id = :t AND who = 'holder'"),
            {"t": tenant},
        )
        access = set(
            db.execute(
                text(
                    "SELECT a.stage, d.code, a.access FROM stage_access a"
                    " JOIN departments d ON d.id = a.department_id WHERE a.tenant_id = :t"
                ),
                {"t": tenant},
            ).tuples()
        )
        settings = db.execute(
            text("SELECT version, scale_words FROM workflow_settings WHERE tenant_id = :t"),
            {"t": tenant},
        ).all()
        waiting_on = dict(
            list(
                db.execute(
                    text(
                        "SELECT code, waiting_on FROM order_statuses"
                        " WHERE tenant_id = :t AND kind = 'exception'"
                    ),
                    {"t": tenant},
                ).tuples()
            )
        )
    alembic_runner.migrate_down_to("0062")
    later = uuid7()
    with alembic_engine.begin() as db:
        scoped(db, later)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": later},
        )
        db.execute(text("SELECT install_workflow_defaults(:t)"), {"t": later})
        db.execute(text("SELECT install_staff_defaults(:t)"), {"t": later})
        seeded = db.scalar(
            text("SELECT count(*) FROM order_statuses WHERE tenant_id = :t"), {"t": later}
        )
    assert seeded == 14
    assert holders == 10
    stages = ("search", "search_qc", "typing", "typing_qc", "rts")
    assert access == {(s, s, "works") for s in stages} | {
        ("search", "search_qc", "sees"),
        ("typing", "typing_qc", "sees"),
    }
    assert [tuple(row) for row in settings] == [
        (1, ["Critical", "Non critical", "MIS", "Average", "Good"])
    ]
    assert waiting_on == {
        "doc_req": "client",
        "hold": "lead",
        "fee_approval": "client",
        "eff_date": "county",
        "clarification": "client",
    }


def test_0064_backfills_the_least_and_keeps_the_criteria(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0063")
    tenant, rating, order, client, product = uuid7(), uuid7(), uuid7(), uuid7(), uuid7()
    rated, rater = uuid7(), uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("SELECT install_workflow_defaults(:t)"), {"t": tenant})
        for who, email in ((rated, "a@acme.example"), (rater, "b@acme.example")):
            db.execute(
                text(
                    "INSERT INTO accounts (id, tenant_id, email, name, status)"
                    " VALUES (:id, :t, :e, 'Asha', 'active')"
                ),
                {"id": who, "t": tenant, "e": email},
            )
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
                " accuracy, completeness, format, overall, defect, rated_at, revision) VALUES"
                " (:id, :t, :o, 'search', :a, :b, 5, 2, 4, 3.67, true, now(), 2)"
            ),
            {"id": rating, "t": tenant, "o": order, "a": rated, "b": rater},
        )
        db.execute(
            text(
                "INSERT INTO order_rating_revisions (id, tenant_id, rating_id, revision, rater_id,"
                " accuracy, completeness, format, overall, defect, rated_at) VALUES (:id, :t,"
                " :r, 1, :b, 4, 5, 5, 4.67, false, now())"
            ),
            {"id": uuid7(), "t": tenant, "r": rating, "b": rater},
        )
    alembic_runner.migrate_up_to("0064")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        current = db.execute(
            text("SELECT score, accuracy, completeness, format, defect FROM order_ratings")
        ).one()
        old = db.execute(text("SELECT score, defect FROM order_rating_revisions")).one()
    assert tuple(current) == (2, 5, 2, 4, True)
    assert tuple(old) == (4, False)
    alembic_runner.migrate_down_one()


def test_0065_opens_a_wait_for_orders_already_waiting(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0064")
    tenant, client, product, held, moving = uuid7(), uuid7(), uuid7(), uuid7(), uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("SELECT install_workflow_defaults(:t)"), {"t": tenant})
        db.execute(
            text("INSERT INTO clients (id, tenant_id, code, name) VALUES (:i, :t, 'ABC', 'A')"),
            {"i": client, "t": tenant},
        )
        db.execute(
            text("INSERT INTO products (id, tenant_id, code, name) VALUES (:i, :t, 'PRO', 'P')"),
            {"i": product, "t": tenant},
        )
        for order, number, status, resume, paused in (
            (held, "ORD-1", "doc_req", "search", "2026-11-01T10:00:00Z"),
            (moving, "ORD-2", "search", None, None),
        ):
            db.execute(
                text(
                    "INSERT INTO orders (id, tenant_id, number, client_id, product_id, tier,"
                    " status_code, resume_status_code, paused_at, property_street, property_city,"
                    " property_state, received_at, promise_hours, turnaround_hours, due_at, fee,"
                    " fee_breakdown) VALUES (:i, :t, :n, :c, :p, 'standard', :s, :r, :pa,"
                    " '1 Main', 'Austin', 'TX', now(), 24, 24, now(), 30, '{}')"
                ),
                {
                    "i": order,
                    "t": tenant,
                    "n": number,
                    "c": client,
                    "p": product,
                    "s": status,
                    "r": resume,
                    "pa": paused,
                },
            )
    alembic_runner.migrate_up_to("0065")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        rows = db.execute(
            text(
                "SELECT order_id, status_code, from_status_code, waiting_on, started_at,"
                " ended_at FROM order_waits"
            )
        ).all()
    alembic_runner.migrate_down_to("0064")
    assert len(rows) == 1
    order, status, came_from, waiting_on, started, ended = rows[0]
    assert (order, status, came_from, waiting_on, ended) == (
        held,
        "doc_req",
        "search",
        "client",
        None,
    )
    assert started == datetime(2026, 11, 1, 10, tzinfo=UTC)


def test_0066_gives_orders_charges_to_every_holder_of_orders_work_at_its_scope(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0065")
    tenant = uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("SELECT install_default_roles(:t)"), {"t": tenant})
    charges = (
        "SELECT r.template_key, g.scope FROM role_grants g JOIN roles r ON r.id = g.role_id"
        " WHERE g.permission = :p ORDER BY r.template_key"
    )
    alembic_runner.migrate_up_to("0066")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        given = db.execute(text(charges), {"p": "orders.charges"}).tuples().all()
        worked = db.execute(text(charges), {"p": "orders.work"}).tuples().all()
        columns = set(
            db.execute(
                text(
                    "SELECT column_name FROM information_schema.columns"
                    " WHERE table_name = 'order_costs'"
                )
            ).scalars()
        )
    alembic_runner.migrate_down_to("0065")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        undone = db.execute(text(charges), {"p": "orders.charges"}).all()
    assert given == worked
    assert given
    assert {"kind", "payee", "paid_how", "has_receipt", "recorded_by_id"} <= columns
    assert undone == []


def test_0069_adds_the_activity_event_kinds(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    check = text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = :n")
    alembic_runner.migrate_up_to("0069")
    with alembic_engine.begin() as db:
        added = db.scalar(check, {"n": "ck_order_events_kind"})
    alembic_runner.migrate_down_to("0068")
    with alembic_engine.begin() as db:
        removed = db.scalar(check, {"n": "ck_order_events_kind"})
    for kind in ("note_added", "charge_recorded", "wait_started", "wait_ended"):
        assert kind in added
        assert kind not in removed
    assert "work_stopped" in removed


def test_0070_adds_the_charge_removed_event_kind(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    check = text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = :n")
    alembic_runner.migrate_up_to("0070")
    with alembic_engine.begin() as db:
        added = db.scalar(check, {"n": "ck_order_events_kind"})
    alembic_runner.migrate_down_to("0069")
    with alembic_engine.begin() as db:
        removed = db.scalar(check, {"n": "ck_order_events_kind"})
    assert "charge_removed" in added
    assert "charge_removed" not in removed
    assert "wait_ended" in removed


def test_0073_keeps_each_companys_paid_accrual(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0072")
    kept, plain, other = (uuid7() for _ in range(3))
    with alembic_engine.begin() as db:
        for tenant in (kept, plain, other):
            scoped(db, tenant)
            db.execute(
                text(
                    "INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"
                ),
                {"t": tenant},
            )
            db.execute(
                text(
                    "INSERT INTO leave_types (id, tenant_id, code, name, days_per_year, accrual)"
                    " VALUES (:id, :t, 'paid', 'Paid leave', :days, 'monthly')"
                ),
                {"id": uuid7(), "t": tenant, "days": 12 if tenant == other else 18},
            )
        scoped(db, kept)
        db.execute(
            text("INSERT INTO leave_policy (id, tenant_id) VALUES (:id, :t)"),
            {"id": uuid7(), "t": kept},
        )
    alembic_runner.migrate_up_to("0073")
    with alembic_engine.begin() as db:
        found = {
            tenant: db.scalar(
                text("SELECT days_per_month FROM leave_policy WHERE tenant_id = :t"),
                {"t": tenant},
            )
            for tenant in (kept, plain, other)
        }
    assert [float(found[t]) for t in (kept, plain, other)] == [1.5, 1.5, 1.0]


def _staff_grants(db: Connection, tenant: UUID) -> dict[str, dict[str, str]]:
    rows = db.execute(
        text(
            "SELECT r.name, g.permission, g.scope, r.template_version FROM roles r"
            " JOIN role_grants g ON g.role_id = r.id WHERE r.tenant_id = :t"
            " AND r.name IN ('Staff', 'QC', 'Wider') AND g.permission IN"
            " ('orders.view', 'orders.read_all')"
        ),
        {"t": tenant},
    )
    found: dict[str, dict[str, str]] = {}
    for name, permission, scope, version in rows.tuples():
        found.setdefault(name, {})[permission] = scope
        found[name]["version"] = str(version)
    return found


def test_0078_gives_staff_and_qc_read_all_and_leaves_customised_roles_alone(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0077")
    tenant, wider, quality = uuid7(), uuid7(), uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("SELECT install_default_roles(:t)"), {"t": tenant})
        db.execute(
            text(
                "INSERT INTO roles (id, tenant_id, name, template_key, template_version)"
                " SELECT :w, :t, 'Wider', template_key, template_version FROM roles"
                " WHERE tenant_id = :t AND name = 'Staff'"
            ),
            {"w": wider, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)"
                " SELECT gen_random_uuid(), :t, :w, permission, scope FROM role_grants g"
                " JOIN roles r ON r.id = g.role_id WHERE r.tenant_id = :t AND r.name = 'Staff'"
            ),
            {"w": wider, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)"
                " VALUES (gen_random_uuid(), :t, :w, 'clients.view', 'company')"
            ),
            {"w": wider, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO roles (id, tenant_id, name, template_key, template_version)"
                " VALUES (:q, :t, 'QC', 'qc', 2)"
            ),
            {"q": quality, "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)"
                " SELECT gen_random_uuid(), :t, :q, g.key, g.value FROM role_templates t,"
                " jsonb_each_text(t.grants) g WHERE t.key = 'qc'"
            ),
            {"q": quality, "t": tenant},
        )
        before = _staff_grants(db, tenant)
    alembic_runner.migrate_up_to("0078")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        after = _staff_grants(db, tenant)
        template = db.execute(
            text("SELECT key, version, grants FROM role_templates WHERE key IN ('processor', 'qc')")
        ).all()
        keys = db.scalar(text("SELECT count(*) FROM capabilities WHERE key = 'orders.read_all'"))
    alembic_runner.migrate_down_to("0077")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        undone = _staff_grants(db, tenant)
        gone = db.scalar(
            text("SELECT count(*) FROM permission_catalogue WHERE key = :k"),
            {"k": "orders.read_all"},
        )
    assert before["Staff"] == before["QC"] == {"orders.view": "company", "version": "2"}
    for name in ("Staff", "QC"):
        assert after[name] == {"orders.view": "own", "orders.read_all": "company", "version": "3"}
    assert after["Wider"] == before["Wider"]
    assert keys == 1
    assert {(row.key, row.version) for row in template} == {("processor", 3), ("qc", 3)}
    assert all(
        row.grants["orders.view"] == "own" and row.grants["orders.read_all"] == "company"
        for row in template
    )
    assert undone == before
    assert gone == 0


def test_0079_feeds_the_monthly_figure_to_paid_else_casual_and_stops_casual_paying_out(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0078")
    both, casual_only, none = (uuid7() for _ in range(3))
    kinds = {both: ("paid", "casual"), casual_only: ("casual",), none: ()}
    with alembic_engine.begin() as db:
        for tenant, codes in kinds.items():
            scoped(db, tenant)
            db.execute(
                text(
                    "INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"
                ),
                {"t": tenant},
            )
            for code in codes:
                db.execute(
                    text(
                        "INSERT INTO leave_types (id, tenant_id, code, name, days_per_year,"
                        " accrual, encashable) VALUES (:id, :t, :c, :c, 8, 'monthly', true)"
                    ),
                    {"id": uuid7(), "t": tenant, "c": code},
                )
        scoped(db, both)
        db.execute(
            text("INSERT INTO leave_policy (id, tenant_id, days_per_month) VALUES (:id, :t, 1.5)"),
            {"id": uuid7(), "t": both},
        )
    alembic_runner.migrate_up_to("0079")
    with alembic_engine.begin() as db:
        found = {
            tenant: db.execute(
                text(
                    "SELECT code, earns_monthly_days, days_per_year, encashable FROM leave_types"
                    " WHERE tenant_id = :t ORDER BY code"
                ),
                {"t": tenant},
            ).all()
            for tenant in kinds
        }
    assert {t: [tuple(r) for r in rows] for t, rows in found.items()} == {
        both: [("casual", False, 8, False), ("paid", True, 18, True)],
        casual_only: [("casual", True, 12, False)],
        none: [],
    }


def test_0082_gives_the_lead_read_all_and_leaves_a_customised_lead_alone(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0081")
    tenant = uuid7()
    held = (
        "SELECT r.name, r.template_version, count(g.id) FILTER"
        " (WHERE g.permission = 'orders.read_all') FROM roles r"
        " LEFT JOIN role_grants g ON g.role_id = r.id"
        " WHERE r.tenant_id = :t AND r.template_key = 'lead' GROUP BY r.name, r.template_version"
    )
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(
            text(
                "UPDATE role_templates SET version = 1, grants = grants - 'orders.read_all'"
                " WHERE key = 'lead'"
            )
        )
        db.execute(text("SELECT install_default_roles(:t)"), {"t": tenant})
        db.execute(
            text(
                "INSERT INTO roles (id, tenant_id, name, template_key, template_version)"
                " VALUES (:w, :t, 'Wider lead', 'lead', 1)"
            ),
            {"w": uuid7(), "t": tenant},
        )
        db.execute(
            text(
                "INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)"
                " SELECT gen_random_uuid(), :t, r.id, g.key, g.value FROM roles r,"
                ' role_templates t, jsonb_each_text(t.grants || \'{"pay.view": "company"}\') g'
                " WHERE r.tenant_id = :t AND r.name = 'Wider lead' AND t.key = 'lead'"
            ),
            {"t": tenant},
        )
        before = set(db.execute(text(held), {"t": tenant}).tuples())
    alembic_runner.migrate_up_to("0082")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        after = set(db.execute(text(held), {"t": tenant}).tuples())
        version = db.scalar(text("SELECT version FROM role_templates WHERE key = 'lead'"))
    alembic_runner.migrate_down_to("0081")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        undone = set(db.execute(text(held), {"t": tenant}).tuples())
    assert before == {("Lead", 1, 0), ("Wider lead", 1, 0)}
    assert after == {("Lead", 2, 1), ("Wider lead", 1, 0)}
    assert version == 2
    assert undone == before


def test_0094_downgrade_turns_given_out_stages_into_manual_ones(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0094")
    tenant, client, product, order, who = uuid7(), uuid7(), uuid7(), uuid7(), uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')"),
            {"t": tenant},
        )
        db.execute(text("SELECT install_workflow_defaults(:t)"), {"t": tenant})
        db.execute(
            text(
                "INSERT INTO accounts (id, tenant_id, email, name, status)"
                " VALUES (:id, :t, 'a@acme.example', 'Asha', 'active')"
            ),
            {"id": who, "t": tenant},
        )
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
                " promise_hours, turnaround_hours, due_at, fee, fee_breakdown, give_out_pending)"
                " VALUES (:i, :t, 'ORD-1', :c, :p, 'standard', 'search', '1 Main', 'Austin',"
                " 'TX', now(), 24, 24, now(), 30, '{}', true)"
            ),
            {"i": order, "t": tenant, "c": client, "p": product},
        )
        db.execute(
            text(
                "INSERT INTO order_stages (id, tenant_id, order_id, stage, status, assignee_id,"
                " planned_on, placed_at, placement_source) VALUES (:i, :t, :o, 'search',"
                " 'assigned', :w, current_date, now(), 'given_out')"
            ),
            {"i": uuid7(), "t": tenant, "o": order, "w": who},
        )
    alembic_runner.migrate_down_to("0093")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        source = db.scalar(text("SELECT placement_source FROM order_stages"))
    alembic_runner.migrate_up_to("0094")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        waiting = db.scalar(text("SELECT give_out_pending FROM orders"))
    assert (source, waiting) == ("manual", False)
