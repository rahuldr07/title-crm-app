from collections.abc import Iterator
from uuid import UUID, uuid7

import pytest
from sqlalchemy import Connection, Engine, Table, UniqueConstraint, text

from titlecrm.core.orm import APP_ROLE
from titlecrm.metadata import metadata

TABLES = metadata().tables
SELF_SCOPED = {"tenants": "id"}
GLOBAL: set[str] = set()
DEFINERS: set[str] = set()
PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
ACCESS = {
    "crud": {"SELECT", "INSERT", "UPDATE", "DELETE"},
    "append": {"SELECT", "INSERT"},
    "read": {"SELECT"},
}


def tenant_column(table: Table) -> str | None:
    if table.name in SELF_SCOPED:
        return SELF_SCOPED[table.name]
    return "tenant_id" if "tenant_id" in table.c else None


@pytest.fixture
def db(owner: Engine) -> Iterator[Connection]:
    with owner.connect() as connection:
        yield connection


def test_every_table_is_scoped_to_a_company_or_declared_global() -> None:
    assert [
        name for name, table in TABLES.items() if not tenant_column(table) and name not in GLOBAL
    ] == []


def test_every_table_declares_its_access_and_audit() -> None:
    wrong = [
        name
        for name, table in TABLES.items()
        if table.info.get("access") not in ACCESS or not isinstance(table.info.get("audited"), bool)
    ]
    assert wrong == []


def test_company_tables_can_be_referenced_with_their_tenant() -> None:
    wrong = [
        name
        for name, table in TABLES.items()
        if "tenant_id" in table.c
        and name != "audit_log"
        and not any(
            isinstance(c, UniqueConstraint)
            and [col.name for col in c.columns] == ["tenant_id", "id"]
            for c in table.constraints
        )
    ]
    assert wrong == []


def test_foreign_keys_between_company_tables_carry_the_tenant() -> None:
    wrong = []
    for table in TABLES.values():
        if "tenant_id" not in table.c:
            continue
        for key in table.foreign_key_constraints:
            local = [column.name for column in key.columns]
            remote = [element.column.name for element in key.elements]
            target = key.referred_table
            if target.name == "tenants":
                ok = local == ["tenant_id"] and remote == ["id"]
            else:
                ok = (
                    "tenant_id" in target.c and local[0] == "tenant_id" and remote[0] == "tenant_id"
                )
            if not ok:
                wrong.append(f"{table.name}{local} -> {target.name}{remote}")
    assert wrong == []


def test_unique_keys_on_company_tables_lead_with_the_tenant() -> None:
    wrong = [
        f"{table.name}.{name}"
        for table in TABLES.values()
        if "tenant_id" in table.c
        for name, first in [
            *(
                (c.name, next(iter(c.columns)).name)
                for c in table.constraints
                if isinstance(c, UniqueConstraint)
            ),
            *((i.name, next(iter(i.columns)).name) for i in table.indexes if i.unique),
        ]
        if first != "tenant_id"
    ]
    assert wrong == []


def test_no_timestamp_without_time_zone(db: Connection) -> None:
    rows = db.execute(
        text(
            "SELECT table_name || '.' || column_name FROM information_schema.columns"
            " WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'"
        )
    ).scalars()
    assert list(rows) == []


def test_row_level_security_is_forced_with_one_tenant_policy(db: Connection) -> None:
    security = dict(
        db.execute(
            text(
                "SELECT c.relname, c.relrowsecurity AND c.relforcerowsecurity FROM pg_class c"
                " JOIN pg_namespace n ON n.oid = c.relnamespace"
                " WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition"
            )
        )
        .tuples()
        .all()
    )
    policies: dict[str, list[tuple[str, str, str, str, str]]] = {}
    for row in db.execute(
        text("SELECT tablename, policyname, permissive, cmd, qual, with_check FROM pg_policies")
    ).tuples():
        policies.setdefault(row[0], []).append(row[1:])
    wrong = []
    for name, table in TABLES.items():
        column = tenant_column(table)
        if column is None:
            continue
        found = policies.get(name, [])
        expected = (
            len(found) == 1
            and found[0][:3] == ("tenant_isolation", "PERMISSIVE", "ALL")
            and found[0][3] == found[0][4]
            and f"({column} = " in found[0][3]
            and "current_setting('app.tenant_id'::text, true)" in found[0][3]
        )
        if not (security.get(name) and expected):
            wrong.append(name)
    assert wrong == []


def test_the_app_role_owns_nothing_and_bypasses_nothing(db: Connection) -> None:
    role = db.execute(
        text(
            "SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles"
            " WHERE rolname = :role"
        ),
        {"role": APP_ROLE},
    ).one()
    owned = db.execute(
        text(
            "SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner"
            " WHERE r.rolname = :role"
        ),
        {"role": APP_ROLE},
    ).scalar_one()
    assert tuple(role) == (False, False, False, False)
    assert owned == 0


def test_the_app_role_has_exactly_the_declared_access(db: Connection) -> None:
    granted: dict[str, set[str]] = {}
    for name, privilege in db.execute(
        text(
            "SELECT c.relname, p.privilege FROM pg_class c"
            " JOIN pg_namespace n ON n.oid = c.relnamespace"
            " CROSS JOIN unnest(CAST(:privileges AS text[])) AS p(privilege)"
            " WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')"
            " AND has_table_privilege(:role, c.oid, p.privilege)"
        ),
        {"role": APP_ROLE, "privileges": list(PRIVILEGES)},
    ).tuples():
        granted.setdefault(name, set()).add(privilege)
    expected = {name: ACCESS[table.info["access"]] for name, table in TABLES.items()}
    assert granted == expected


def test_security_definer_functions_are_allowlisted(db: Connection) -> None:
    rows = db.execute(
        text(
            "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
            " WHERE n.nspname = 'public' AND p.prosecdef"
        )
    ).scalars()
    assert set(rows) == DEFINERS


def test_every_audited_table_has_the_audit_trigger(db: Connection) -> None:
    triggers = dict(
        db.execute(
            text(
                "SELECT c.relname, encode(t.tgargs, 'escape') FROM pg_trigger t"
                " JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid"
                " WHERE t.tgname = 'audit' AND p.proname = 'audit_row' AND NOT t.tgisinternal"
            )
        )
        .tuples()
        .all()
    )
    wrong = [
        name
        for name, table in TABLES.items()
        if table.info["audited"]
        and not triggers.get(name, "").startswith(f"{tenant_column(table)}\\000")
    ]
    unexpected = [name for name in triggers if not TABLES[name].info["audited"]]
    assert (wrong, unexpected) == ([], [])


def scoped(db: Connection, tenant: UUID, user: UUID | None = None) -> None:
    db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant)})
    if user:
        db.execute(text("SELECT set_config('app.user_id', :u, true)"), {"u": str(user)})
        db.execute(text("SELECT set_config('app.command', 'tests.probe', true)"))


def test_the_audit_trigger_records_who_changed_what(db: Connection) -> None:
    tenant, user = uuid7(), uuid7()
    with db.begin():
        scoped(db, tenant, user)
        db.execute(
            text(
                "INSERT INTO tenants (id, slug, name, status) VALUES (:id, :slug, 'Acme', 'active')"
            ),
            {"id": tenant, "slug": f"acme-{tenant.hex[-8:]}"},
        )
        db.execute(text("UPDATE tenants SET name = name WHERE id = :id"), {"id": tenant})
        db.execute(text("UPDATE tenants SET name = 'Acme Title' WHERE id = :id"), {"id": tenant})
        rows = db.execute(
            text(
                "SELECT operation, old_values ->> 'name', new_values ->> 'name', actor_id, command"
                " FROM audit_log WHERE row_id = :id ORDER BY operation"
            ),
            {"id": tenant},
        ).tuples()
        assert list(rows) == [
            ("INSERT", None, "Acme", user, "tests.probe"),
            ("UPDATE", "Acme", "Acme Title", user, "tests.probe"),
        ]


def test_the_audit_trigger_leaves_out_excluded_columns(db: Connection) -> None:
    tenant = uuid7()
    with db.begin():
        scoped(db, tenant)
        db.execute(text("CREATE TEMP TABLE secrets (id uuid, tenant_id uuid, pan text, note text)"))
        db.execute(
            text(
                "CREATE TRIGGER audit AFTER INSERT ON secrets"
                " FOR EACH ROW EXECUTE FUNCTION audit_row('tenant_id', 'pan')"
            )
        )
        row = uuid7()
        db.execute(
            text("INSERT INTO secrets VALUES (:id, :tenant, 'ABCDE1234F', 'kept')"),
            {"id": row, "tenant": tenant},
        )
        logged = db.execute(
            text("SELECT new_values FROM audit_log WHERE row_id = :id"), {"id": row}
        ).scalar_one()
        assert logged == {"id": str(row), "tenant_id": str(tenant), "note": "kept"}
        db.rollback()


def test_the_app_role_sees_only_its_own_company(owner: Engine, app: Engine) -> None:
    mine, theirs = uuid7(), uuid7()
    with owner.begin() as db:
        for tenant in (mine, theirs):
            scoped(db, tenant)
            db.execute(
                text(
                    "INSERT INTO tenants (id, slug, name, status)"
                    " VALUES (:id, :slug, 'Co', 'active')"
                ),
                {"id": tenant, "slug": tenant.hex},
            )
    with app.begin() as db:
        scoped(db, mine)
        seen = db.execute(text("SELECT id FROM tenants")).scalars().all()
        logged = db.execute(text("SELECT DISTINCT tenant_id FROM audit_log")).scalars().all()
    with app.begin() as db:
        unscoped = db.execute(text("SELECT count(*) FROM tenants")).scalar_one()
    assert (seen, logged, unscoped) == ([mine], [mine], 0)
