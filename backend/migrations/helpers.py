from collections.abc import Sequence
from datetime import datetime
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from titlecrm.core.orm import APP_ROLE, Access

PRIVILEGES: dict[Access, str] = {
    "crud": "SELECT, INSERT, UPDATE, DELETE",
    "edit": "SELECT, INSERT, UPDATE",
    "append": "SELECT, INSERT",
    "read": "SELECT",
}
CURRENT_TENANT = "(SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)"


def grant_app(table: str, access: Access) -> None:
    op.execute(f"GRANT {PRIVILEGES[access]} ON {table} TO {APP_ROLE}")


def enable_tenant_rls(table: str, column: str = "tenant_id") -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY tenant_isolation ON {table}"
        f" USING ({column} = {CURRENT_TENANT})"
        f" WITH CHECK ({column} = {CURRENT_TENANT})"
    )


def audit(table: str, tenant_column: str = "tenant_id", exclude: Sequence[str] = ()) -> None:
    arguments = ", ".join(f"'{name}'" for name in (tenant_column, *exclude))
    op.execute(
        f"CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON {table}"
        f" FOR EACH ROW EXECUTE FUNCTION audit_row({arguments})"
    )


def company_table(table: str, access: Access = "crud", exclude: Sequence[str] = ()) -> None:
    enable_tenant_rls(table)
    grant_app(table, access)
    audit(table, exclude=exclude)


ANONYMOUS_ONLY = """
  IF current_setting('app.scope', true) IS DISTINCT FROM 'anonymous' THEN
    RAISE EXCEPTION '% runs only in the anonymous scope', '{name}' USING ERRCODE = '42501';
  END IF;
"""
PLATFORM_ONLY = """
  IF current_setting('app.scope', true) IS DISTINCT FROM 'platform' THEN
    RAISE EXCEPTION '% runs only in the platform scope', '{name}' USING ERRCODE = '42501';
  END IF;
"""
DEFINER = "LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp"
SQL_DEFINER = "LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp"


def grant_definer(signature: str) -> None:
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO {APP_ROLE}")


def create_definer(
    signature: str, body: str, *, anonymous_only: bool = True, platform_only: bool = False
) -> None:
    name = signature.split("(", maxsplit=1)[0]
    if platform_only:
        guard = PLATFORM_ONLY.format(name=name)
    else:
        guard = ANONYMOUS_ONLY.format(name=name) if anonymous_only else ""
    op.execute(body.replace("{header}", DEFINER).replace("{guard}", guard))
    grant_definer(signature)


def create_sql_definer(signature: str, body: str) -> None:
    op.execute(body.replace("{header}", SQL_DEFINER))
    grant_definer(signature)


CAPABILITIES = sa.table(
    "capabilities",
    sa.column("key", sa.Text()),
    sa.column("description", sa.Text()),
    sa.column("default_roles", postgresql.ARRAY(sa.Text())),
    sa.column("needs_passkey", sa.Boolean()),
)
ROLES = sa.table(
    "roles", sa.column("id", sa.Uuid()), sa.column("tenant_id", sa.Uuid()), sa.column("key")
)
GRANTS = sa.table(
    "grants",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("capability", sa.Text()),
    sa.column("effect", sa.Text()),
    sa.column("role_id", sa.Uuid()),
)


def add_capabilities(*rows: tuple[str, str, Sequence[str]], passkey: bool = False) -> None:
    op.execute(
        sa.insert(CAPABILITIES).values(
            [
                {
                    "key": key,
                    "description": text,
                    "default_roles": sa.cast(
                        postgresql.array(list(roles), type_=sa.Text()), postgresql.ARRAY(sa.Text())
                    ),
                }
                | ({"needs_passkey": True} if passkey else {})
                for key, text, roles in rows
            ]
        )
    )
    chosen = (
        sa.select(
            sa.func.gen_random_uuid(),
            ROLES.c.tenant_id,
            CAPABILITIES.c.key,
            sa.literal("allow"),
            ROLES.c.id,
        )
        .join_from(CAPABILITIES, ROLES, ROLES.c.key == sa.any_(CAPABILITIES.c.default_roles))
        .where(CAPABILITIES.c.key.in_([key for key, _, _ in rows]))
    )
    op.execute(
        postgresql.insert(GRANTS)
        .from_select(["id", "tenant_id", "capability", "effect", "role_id"], chosen)
        .on_conflict_do_nothing()
    )


def remove_capabilities(*keys: str) -> None:
    op.execute(sa.delete(GRANTS).where(GRANTS.c.capability.in_(keys)))
    op.execute(sa.delete(CAPABILITIES).where(CAPABILITIES.c.key.in_(keys)))


def stamps() -> list[sa.Column[datetime]]:
    return [
        sa.Column(name, sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False)
        for name in ("created_at", "updated_at")
    ]


def company_keys(table: str, *, account: bool = True) -> list[sa.Constraint]:
    found: list[sa.Constraint] = [
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f(f"fk_{table}_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f(f"uq_{table}_tenant_id_id")),
    ]
    if account:
        found.append(
            sa.ForeignKeyConstraint(
                ["tenant_id", "account_id"],
                ["accounts.tenant_id", "accounts.id"],
                name=op.f(f"fk_{table}_tenant_id_account_id_accounts"),
            )
        )
    return found


def account_table(
    name: str, *columns: sa.Column[Any] | sa.CheckConstraint, unique: Sequence[str] = ()
) -> None:
    extra = (
        [
            sa.UniqueConstraint(
                "tenant_id", *unique, name=op.f(f"uq_{name}_tenant_id_{'_'.join(unique)}")
            )
        ]
        if unique
        else []
    )
    op.create_table(
        name,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        *columns,
        *stamps(),
        *company_keys(name),
        *extra,
    )
    enable_tenant_rls(name)
    grant_app(name, "crud")


CURRENT_SCOPE = "(SELECT current_setting('app.scope', true))"


def enable_anonymous_rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY anonymous_only ON {table}"
        f" USING ({CURRENT_SCOPE} = 'anonymous') WITH CHECK ({CURRENT_SCOPE} = 'anonymous')"
    )


def enable_platform_rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY platform_only ON {table}"
        f" USING ({CURRENT_SCOPE} = 'platform') WITH CHECK ({CURRENT_SCOPE} = 'platform')"
    )
