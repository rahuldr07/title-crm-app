from collections.abc import Iterator
from uuid import UUID, uuid7

import pytest
from sqlalchemy import Connection, Engine, Table, UniqueConstraint, text

from titlecrm.core.orm import APP_ROLE
from titlecrm.metadata import metadata

TABLES = metadata().tables
SELF_SCOPED = {"tenants": "id"}
GLOBAL = {"capabilities", "permission_catalogue", "permission_scopes", "role_templates"}
PLATFORM = {
    "platform_accounts",
    "platform_passkeys",
    "platform_sessions",
    "platform_events",
    "job_failures",
}
ANONYMOUS = {"rate_hits", "spent_proofs"}
VIEWS = {
    "capability_sources": "read",
    "effective_capabilities": "read",
    "grant_sources": "read",
    "effective_grants": "read",
}
DEFINERS = {
    "purge_logs",
    "provision_tenant",
    "claim_due_schedules",
    "advance_schedule",
    "count_unhandled_events",
    "find_accounts",
    "session_by_token",
    "touch_session",
    "record_security_event",
    "challenge_by_token",
    "link_by_token",
    "extend_audit_partitions",
    "platform_tenants",
    "platform_change_plan",
    "platform_set_status",
    "platform_usage",
    "platform_set_retention",
    "platform_mark_deletion",
    "platform_unmark_deletion",
    "platform_confirm_deletion",
    "platform_erase_batch",
    "platform_offboarding_sweep",
    "platform_expire_exports",
    "platform_request_export",
    "platform_exports",
    "platform_export_file",
    "start_impersonation",
    "end_impersonation",
    "expired_role_members",
    "intake_tenant_by_address",
    "intake_stale_messages",
    "chat_my_conversations",
    "chat_system",
    "chat_fixed",
    "search_order_ids",
    "search_order_idents",
    "search_draft_lender_ids",
}
CHAT_MEMBERSHIP = {
    "chat_conversations",
    "chat_counters",
    "chat_members",
    "chat_member_state",
    "chat_messages",
    "chat_mentions",
    "chat_message_orders",
    "chat_message_revisions",
    "chat_reactions",
}
PINNED = "search_path=pg_catalog, public, pg_temp"
PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
ACCESS = {
    "crud": {"SELECT", "INSERT", "UPDATE", "DELETE"},
    "edit": {"SELECT", "INSERT", "UPDATE"},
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
        name
        for name, table in TABLES.items()
        if not tenant_column(table) and name not in GLOBAL | PLATFORM | ANONYMOUS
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
            elif "tenant_id" in target.c:
                ok = local[0] == "tenant_id" and remote[0] == "tenant_id"
            else:
                ok = target.name in GLOBAL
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


def policy(column: str) -> str:
    return (
        f"({column} = ( SELECT (NULLIF(current_setting('app.tenant_id'::text, true),"
        " ''::text))::uuid AS \"nullif\"))"
    )


def test_every_company_table_has_exactly_the_tenant_policy(db: Connection) -> None:
    policies: dict[str, list[tuple[str, str, str, str | None, str | None]]] = {}
    for row in db.execute(
        text("SELECT tablename, policyname, permissive, cmd, qual, with_check FROM pg_policies")
    ).tuples():
        policies.setdefault(row[0], []).append(row[1:])
    enabled = {
        name: (on, forced)
        for name, on, forced in db.execute(
            text(
                "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c"
                " JOIN pg_namespace n ON n.oid = c.relnamespace"
                " WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition"
            )
        ).tuples()
    }
    wrong = {
        name: (enabled.get(name), policies.get(name))
        for name, table in TABLES.items()
        if (column := tenant_column(table))
        and (
            enabled.get(name) != (True, False)
            or [row for row in policies.get(name, []) if row[0] != "chat_membership"]
            != [("tenant_isolation", "PERMISSIVE", "ALL", policy(column), policy(column))]
            or [row[:3] for row in policies.get(name, []) if row[0] == "chat_membership"]
            != ([("chat_membership", "RESTRICTIVE", "ALL")] if name in CHAT_MEMBERSHIP else [])
        )
    }
    assert wrong == {}


def test_every_function_pins_its_search_path_with_pg_temp_last(db: Connection) -> None:
    rows = db.execute(
        text(
            "SELECT p.proname, p.proconfig FROM pg_proc p"
            " JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'"
        )
    ).tuples()
    assert {name: config for name, config in rows if config != [PINNED]} == {}


def test_views_run_with_the_callers_rights(db: Connection) -> None:
    rows = db.execute(
        text(
            "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
            " WHERE n.nspname = 'public' AND c.relkind = 'v'"
            " AND NOT coalesce(c.reloptions, '{}') @> ARRAY['security_invoker=true']"
        )
    ).scalars()
    assert list(rows) == []


def test_the_owner_reaches_every_company_for_migrations_and_allowlisted_functions(
    owner: Engine,
) -> None:
    with owner.begin() as db:
        for tenant in (uuid7(), uuid7()):
            scoped(db, tenant)
            db.execute(
                text(
                    "INSERT INTO tenants (id, slug, name, status)"
                    " VALUES (:id, :slug, 'Co', 'active')"
                ),
                {"id": tenant, "slug": f"reach-{tenant.hex}"},
            )
    with owner.begin() as db:
        count = db.execute(text("SELECT count(*) FROM tenants WHERE slug LIKE 'reach-%'"))
        assert count.scalar_one() == 2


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
    memberships = db.execute(
        text(
            "SELECT count(*) FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member"
            " WHERE r.rolname = :role"
        ),
        {"role": APP_ROLE},
    ).scalar_one()
    creates = db.execute(
        text(
            "SELECT has_schema_privilege(:role, 'public', 'CREATE'),"
            " has_database_privilege(:role, current_database(), 'CREATE')"
        ),
        {"role": APP_ROLE},
    ).one()
    assert tuple(role) == (False, False, False, False)
    assert (owned, memberships, tuple(creates)) == (0, 0, (False, False))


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
    expected |= {name: ACCESS[access] for name, access in VIEWS.items()}
    expected["alembic_version"] = ACCESS["read"]
    assert granted == expected


def test_security_definer_functions_are_allowlisted_and_not_public(db: Connection) -> None:
    rows = db.execute(
        text(
            "SELECT p.proname, has_function_privilege('public', p.oid, 'EXECUTE')"
            " FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
            " WHERE n.nspname = 'public' AND p.prosecdef"
        )
    ).tuples()
    assert dict(rows.all()) == dict.fromkeys(DEFINERS, False)


def test_every_audited_table_has_the_audit_trigger(db: Connection) -> None:
    triggers = dict(
        db.execute(
            text(
                "SELECT c.relname, encode(t.tgargs, 'escape') FROM pg_trigger t"
                " JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid"
                " WHERE t.tgname = 'audit' AND p.proname = 'audit_row' AND NOT t.tgisinternal"
                " AND t.tgtype = 29"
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
    unexpected = [
        name for name in triggers if name not in TABLES or not TABLES[name].info["audited"]
    ]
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


def test_the_audit_trigger_leaves_out_excluded_columns_but_notes_their_change(
    db: Connection,
) -> None:
    tenant, row = uuid7(), uuid7()
    with db.begin():
        scoped(db, tenant)
        db.execute(text("CREATE TEMP TABLE secrets (id uuid, tenant_id uuid, pan text, note text)"))
        db.execute(
            text(
                "CREATE TRIGGER audit AFTER INSERT OR UPDATE ON secrets"
                " FOR EACH ROW EXECUTE FUNCTION audit_row('tenant_id', 'pan')"
            )
        )
        db.execute(
            text("INSERT INTO secrets VALUES (:id, :tenant, 'ABCDE1234F', 'kept')"),
            {"id": row, "tenant": tenant},
        )
        db.execute(text("UPDATE secrets SET pan = 'ZZZZZ9999Z' WHERE id = :id"), {"id": row})
        logged = db.execute(
            text(
                "SELECT operation, old_values, new_values, redacted_changes FROM audit_log"
                " WHERE row_id = :id ORDER BY operation"
            ),
            {"id": row},
        ).tuples()
        kept = {"id": str(row), "tenant_id": str(tenant), "note": "kept"}
        assert list(logged) == [("INSERT", None, kept, ["pan"]), ("UPDATE", kept, kept, ["pan"])]
        db.rollback()


def test_a_temp_table_cannot_divert_the_audit_log(owner: Engine) -> None:
    tenant = uuid7()
    with owner.begin() as db:
        db.execute(
            text(
                "CREATE TEMP TABLE audit_log (LIKE public.audit_log INCLUDING DEFAULTS)"
                " ON COMMIT DROP"
            )
        )
        scoped(db, tenant)
        db.execute(
            text("INSERT INTO tenants (id, slug, name, status) VALUES (:id, :id, 'Co', 'active')"),
            {"id": tenant},
        )
        diverted = db.execute(text("SELECT count(*) FROM pg_temp.audit_log")).scalar_one()
        kept = db.execute(
            text("SELECT count(*) FROM public.audit_log WHERE row_id = :id"), {"id": tenant}
        ).scalar_one()
        assert (diverted, kept) == (0, 1)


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


def test_this_months_audit_partition_exists(db: Connection) -> None:
    found = db.execute(
        text(
            "SELECT count(*) FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid"
            " WHERE i.inhparent = 'public.audit_log'::regclass"
            " AND c.relname IN ('audit_log_' || to_char(now(), 'YYYY_MM'),"
            " 'audit_log_' || to_char(now() + interval '15 months', 'YYYY_MM'))"
        )
    ).scalar_one()
    assert found == 2


def test_job_functions_pin_their_search_path_and_the_app_role_runs_jobs(db: Connection) -> None:
    unpinned = db.execute(
        text(
            "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
            " WHERE n.nspname = 'procrastinate'"
            " AND p.proconfig IS DISTINCT FROM"
            " ARRAY['search_path=pg_catalog, procrastinate, pg_temp']"
        )
    ).scalars()
    granted = db.execute(
        text(
            "SELECT DISTINCT c.relname FROM pg_class c"
            " JOIN pg_namespace n ON n.oid = c.relnamespace"
            " WHERE n.nspname = 'procrastinate' AND c.relkind = 'r'"
            " AND NOT has_table_privilege(:role, c.oid, 'SELECT, INSERT, UPDATE, DELETE')"
        ),
        {"role": APP_ROLE},
    ).scalars()
    assert (list(unpinned), list(granted)) == ([], [])
