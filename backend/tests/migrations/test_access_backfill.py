from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

from pytest_alembic import MigrationContext
from sqlalchemy import Connection, Engine, text

from tests.architecture.test_catalog import scoped
from titlecrm.core.catalogue import TEMPLATES

START = datetime(2026, 11, 1, tzinfo=UTC)


def add(db: Connection, sql: str, **values: Any) -> None:
    db.execute(text(sql), values)


def person(db: Connection, tenant: UUID, name: str) -> UUID:
    made = uuid7()
    add(
        db,
        "INSERT INTO accounts (id, tenant_id, email, name, status)"
        " VALUES (:id, :t, :email, :name, 'active')",
        id=made,
        t=tenant,
        email=f"{name}@acme.example",
        name=name,
    )
    return made


def role(db: Connection, tenant: UUID, key: str | None = None, name: str = "") -> UUID:
    if key is not None:
        return db.execute(
            text("SELECT id FROM roles WHERE tenant_id = :t AND key = :k"), {"t": tenant, "k": key}
        ).scalar_one()
    made = uuid7()
    add(
        db,
        "INSERT INTO roles (id, tenant_id, name) VALUES (:id, :t, :n)",
        id=made,
        t=tenant,
        n=name,
    )
    return made


def join(db: Connection, tenant: UUID, who: UUID, joined: UUID, order: int) -> None:
    add(
        db,
        "INSERT INTO role_members (id, tenant_id, role_id, account_id, created_at)"
        " VALUES (:id, :t, :r, :a, :at)",
        id=uuid7(),
        t=tenant,
        r=joined,
        a=who,
        at=START + timedelta(minutes=order),
    )


def allow(
    db: Connection, tenant: UUID, capability: str, effect: str = "allow", **subject: UUID
) -> None:
    add(
        db,
        "INSERT INTO grants (id, tenant_id, capability, effect, role_id, department_id, account_id)"
        " VALUES (:id, :t, :c, :e, :role, :department, :account)",
        id=uuid7(),
        t=tenant,
        c=capability,
        e=effect,
        role=subject.get("role_id"),
        department=subject.get("department_id"),
        account=subject.get("account_id"),
    )


def test_0048_moves_roles_to_scoped_grants_and_reports_what_it_drops(
    alembic_runner: MigrationContext, alembic_engine: Engine
) -> None:
    alembic_runner.migrate_up_to("0047")
    tenant = uuid7()
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        add(
            db,
            "INSERT INTO tenants (id, slug, name, status) VALUES (:t, :t, 'Co', 'active')",
            t=tenant,
        )
        add(db, "SELECT install_default_roles(:t)", t=tenant)
        boss, led, worker, busy = (person(db, tenant, n) for n in ("boss", "led", "worker", "busy"))
        approvers = role(db, tenant, name="Approvers")
        cover = role(db, tenant, name="Cover")
        department = uuid7()
        add(
            db,
            "INSERT INTO departments (id, tenant_id, code, name)"
            " VALUES (:id, :t, 'night', 'Night')",
            id=department,
            t=tenant,
        )
        join(db, tenant, boss, role(db, tenant, "admin"), 0)
        join(db, tenant, led, role(db, tenant, "lead"), 0)
        join(db, tenant, worker, role(db, tenant, "staff"), 0)
        join(db, tenant, busy, approvers, 0)
        join(db, tenant, busy, cover, 1)
        join(db, tenant, busy, role(db, tenant, "lead"), 2)
        for capability in ("orders.view.all", "leave.approve", "attendance.approve_overtime"):
            allow(db, tenant, capability, role_id=approvers)
        allow(db, tenant, "loans.approve", "deny", role_id=approvers)
        allow(db, tenant, "audit.view", account_id=led)
        allow(db, tenant, "platform.impersonate", account_id=worker)
        allow(db, tenant, "loans.approve", department_id=department)
    alembic_runner.migrate_up_to("0048")
    with alembic_engine.begin() as db:
        scoped(db, tenant)
        roles = {
            row.name: row
            for row in db.execute(
                text(
                    "SELECT id, key, name, is_owner, template_key FROM roles WHERE tenant_id = :t"
                ),
                {"t": tenant},
            )
        }
        granted: dict[str, dict[str, str]] = {}
        for name, permission, scope in db.execute(
            text(
                "SELECT r.name, g.permission, g.scope FROM role_grants g"
                " JOIN roles r ON r.id = g.role_id WHERE g.tenant_id = :t"
            ),
            {"t": tenant},
        ):
            granted.setdefault(name, {})[permission] = scope
        kept = db.execute(
            text("SELECT capability, account_id FROM grants WHERE tenant_id = :t"), {"t": tenant}
        ).all()
        seats = db.execute(
            text(
                "SELECT role_id, is_primary FROM role_members WHERE account_id = :a"
                " ORDER BY is_primary DESC"
            ),
            {"a": busy},
        ).all()
        report = db.execute(
            text("SELECT detail FROM permission_events WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()
    assert [name for name, row in roles.items() if row.is_owner] == ["Company admin"]
    assert (roles["Lead"].template_key, roles["Staff"].template_key) == ("lead", "processor")
    assert granted["Lead"] == {k: v.value for k, v in TEMPLATES["lead"].grants.items()}
    assert granted["Staff"] == {k: v.value for k, v in TEMPLATES["processor"].grants.items()}
    assert "Company admin" not in granted
    assert granted["Approvers"] == {
        "orders.view": "company",
        "leave.approve": "department",
        "attendance.approve": "department",
    }
    assert [tuple(row) for row in kept] == [("platform.impersonate", worker)]
    assert [tuple(row) for row in seats] == [(approvers, True), (cover, False)]
    assert sorted(row["capability"] for row in report["dropped_grants"]) == [
        "audit.view",
        "loans.approve",
        "loans.approve",
    ]
    assert report["dropped_memberships"] == [
        {"account_id": str(busy), "role_id": str(roles["Lead"].id)}
    ]
