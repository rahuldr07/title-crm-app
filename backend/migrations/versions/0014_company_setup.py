import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)
from titlecrm.core.orm import APP_ROLE

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    ("company.view", "See the company profile, settings, plan, seats and holidays", ADMIN),
    ("company.manage", "Change the company settings and holidays", ADMIN),
)
DATE_FORMATS = "'dd MMM yyyy', 'dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd'"
OLD_SIGNATURE = "provision_tenant(uuid, text, text)"
NEW_SIGNATURE = "provision_tenant(uuid, text, text, text, integer, text, text)"
PROVISION = """
CREATE FUNCTION provision_tenant(
  p_id uuid, p_slug text, p_name text, p_plan text DEFAULT 'standard',
  p_seats integer DEFAULT 50, p_admin_email text DEFAULT NULL, p_admin_name text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  admin_id uuid;
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'platform' THEN
    RAISE EXCEPTION 'provision_tenant runs only in the platform scope' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.tenants (id, slug, name, status, plan, seats)
    VALUES (p_id, p_slug, p_name, 'active', p_plan, p_seats);
  PERFORM public.install_default_roles(p_id);
  INSERT INTO public.company_settings (id, tenant_id) VALUES (gen_random_uuid(), p_id);
  IF p_admin_email IS NOT NULL THEN
    admin_id := gen_random_uuid();
    INSERT INTO public.accounts (id, tenant_id, email, name, status, invited_at)
      VALUES (admin_id, p_id, p_admin_email, coalesce(p_admin_name, p_admin_email),
              'invited', now());
    INSERT INTO public.role_members (id, tenant_id, role_id, account_id)
      SELECT gen_random_uuid(), p_id, r.id, admin_id
        FROM public.roles r WHERE r.tenant_id = p_id AND r.key = 'admin';
  END IF;
  RETURN p_id;
END
$$
"""
PREVIOUS = """
CREATE FUNCTION provision_tenant(p_id uuid, p_slug text, p_name text) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'platform' THEN
    RAISE EXCEPTION 'provision_tenant runs only in the platform scope' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.tenants (id, slug, name, status) VALUES (p_id, p_slug, p_name, 'active');
  PERFORM public.install_default_roles(p_id);
  RETURN p_id;
END
$$
"""


def execute_for_app(signature: str) -> None:
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO {APP_ROLE}")


def upgrade() -> None:
    op.add_column(
        "tenants",
        sa.Column("plan", sa.Text(), server_default=sa.text("'standard'"), nullable=False),
    )
    op.add_column(
        "tenants", sa.Column("seats", sa.BigInteger(), server_default=sa.text("50"), nullable=False)
    )
    op.create_check_constraint(op.f("ck_tenants_seats"), "tenants", "seats >= 1")
    op.create_table(
        "company_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("home_state", sa.Text(), nullable=True),
        sa.Column("staff_tz", sa.Text(), server_default=sa.text("'Asia/Kolkata'"), nullable=False),
        sa.Column(
            "client_tz", sa.Text(), server_default=sa.text("'America/New_York'"), nullable=False
        ),
        sa.Column(
            "date_format", sa.Text(), server_default=sa.text("'dd MMM yyyy'"), nullable=False
        ),
        *stamps(),
        *company_keys("company_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_company_settings_tenant_id")),
        sa.CheckConstraint(
            f"date_format IN ({DATE_FORMATS})", name=op.f("ck_company_settings_date_format")
        ),
    )
    company_table("company_settings")
    op.execute(
        "INSERT INTO company_settings (id, tenant_id) SELECT gen_random_uuid(), t.id FROM tenants t"
    )
    op.create_table(
        "holidays",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("calendar", sa.Text(), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("holidays", account=False),
        sa.CheckConstraint("calendar IN ('staff', 'client')", name=op.f("ck_holidays_calendar")),
    )
    op.create_index(
        "uq_holidays_live",
        "holidays",
        ["tenant_id", "calendar", "day"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
    )
    company_table("holidays")
    add_capabilities(*CAPABILITIES)
    op.execute(f"DROP FUNCTION {OLD_SIGNATURE}")
    op.execute(PROVISION)
    execute_for_app(NEW_SIGNATURE)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {NEW_SIGNATURE}")
    op.execute(PREVIOUS)
    execute_for_app(OLD_SIGNATURE)
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("holidays")
    op.drop_table("company_settings")
    op.drop_constraint(op.f("ck_tenants_seats"), "tenants", type_="check")
    op.drop_column("tenants", "seats")
    op.drop_column("tenants", "plan")
