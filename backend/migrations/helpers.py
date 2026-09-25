from collections.abc import Sequence

from alembic import op

from titlecrm.core.orm import APP_ROLE, Access

PRIVILEGES: dict[Access, str] = {
    "crud": "SELECT, INSERT, UPDATE, DELETE",
    "append": "SELECT, INSERT",
    "read": "SELECT",
}
CURRENT_TENANT = "(SELECT nullif(current_setting('app.tenant_id', true), '')::uuid)"


def grant_app(table: str, access: Access) -> None:
    op.execute(f"GRANT {PRIVILEGES[access]} ON {table} TO {APP_ROLE}")


def enable_tenant_rls(table: str, column: str = "tenant_id") -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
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
