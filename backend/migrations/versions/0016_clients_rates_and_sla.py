import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    ("clients.view", "See clients and products", ADMIN),
    ("clients.manage", "Create, change and deactivate clients and products", ADMIN),
    ("rates.view", "See rate cards and look up prices", ADMIN),
    ("rates.manage", "Create, change and remove rate cards", ADMIN),
    ("settings.workflow.view", "See statuses and promise rules", ADMIN),
    ("settings.workflow.manage", "Change statuses and promise rules", ADMIN),
)
DEFAULTS_SIGNATURE = "install_workflow_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_workflow_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.order_statuses
    (id, tenant_id, code, name, kind, position, pauses_clock, needs_reason, is_locked)
  SELECT gen_random_uuid(), p_tenant, s.code, s.name, s.kind, s.position,
         s.kind = 'exception', s.kind = 'exception' OR s.code = 'canceled',
         s.kind = 'terminal'
    FROM (VALUES
      ('search', 'Search', 'main', 1),
      ('wip', 'WIP', 'main', 2),
      ('search_qc', 'Search QC', 'main', 3),
      ('typing', 'Typing', 'main', 4),
      ('typing_qc', 'Typing QC', 'main', 5),
      ('rts', 'RTS', 'main', 6),
      ('upload', 'Upload', 'main', 7),
      ('doc_req', 'Doc Req', 'exception', 8),
      ('hold', 'Hold', 'exception', 9),
      ('fee_approval', 'Fee Approval', 'exception', 10),
      ('eff_date', 'Eff Date', 'exception', 11),
      ('clarification', 'Clarification', 'exception', 12),
      ('sent', 'Sent', 'terminal', 13),
      ('canceled', 'Canceled', 'terminal', 14)
    ) AS s(code, name, kind, position)
  ON CONFLICT DO NOTHING;
  IF NOT EXISTS (
    SELECT FROM public.promise_rules
     WHERE tenant_id = p_tenant AND client_id IS NULL AND product_id IS NULL
       AND removed_at IS NULL
  ) THEN
    INSERT INTO public.promise_rules (id, tenant_id, promise_hours)
      VALUES (gen_random_uuid(), p_tenant, 24);
  END IF;
END
$$
"""


PROVISION = """
CREATE OR REPLACE FUNCTION provision_tenant(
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
{extra}  IF p_admin_email IS NOT NULL THEN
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


def provision(extra: str) -> str:
    return PROVISION.replace("{extra}", extra)


def scope_keys(table: str) -> list[sa.Constraint]:
    return [
        sa.ForeignKeyConstraint(
            ["tenant_id", "client_id"],
            ["clients.tenant_id", "clients.id"],
            name=op.f(f"fk_{table}_tenant_id_client_id_clients"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "product_id"],
            ["products.tenant_id", "products.id"],
            name=op.f(f"fk_{table}_tenant_id_product_id_products"),
        ),
    ]


def upgrade() -> None:
    op.create_table(
        "clients",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "invoices_every_order", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("priority_divisor", sa.BigInteger(), nullable=True),
        sa.Column("rush_divisor", sa.BigInteger(), nullable=True),
        sa.Column("rush_minimum_hours", sa.BigInteger(), nullable=True),
        sa.Column(
            "timezone", sa.Text(), server_default=sa.text("'America/New_York'"), nullable=False
        ),
        *stamps(),
        *company_keys("clients", account=False),
        sa.UniqueConstraint("tenant_id", "code", name=op.f("uq_clients_tenant_id_code")),
        sa.CheckConstraint("code ~ '^[A-Z0-9]{2,8}$'", name=op.f("ck_clients_code_format")),
        sa.CheckConstraint("priority_divisor >= 1", name=op.f("ck_clients_priority_divisor")),
        sa.CheckConstraint("rush_divisor >= 1", name=op.f("ck_clients_rush_divisor")),
        sa.CheckConstraint("rush_minimum_hours >= 1", name=op.f("ck_clients_rush_minimum_hours")),
    )
    company_table("clients")
    op.create_table(
        "products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        *stamps(),
        *company_keys("products", account=False),
        sa.UniqueConstraint("tenant_id", "code", name=op.f("uq_products_tenant_id_code")),
        sa.CheckConstraint("code ~ '^[A-Z0-9_]{2,16}$'", name=op.f("ck_products_code_format")),
    )
    company_table("products")
    op.create_table(
        "rate_cards",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=True),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column(
            "priority_surcharge", sa.Numeric(14, 2), server_default=sa.text("4.00"), nullable=False
        ),
        sa.Column(
            "rush_surcharge", sa.Numeric(14, 2), server_default=sa.text("9.00"), nullable=False
        ),
        *stamps(),
        *company_keys("rate_cards", account=False),
        *scope_keys("rate_cards"),
        sa.UniqueConstraint(
            "tenant_id",
            "client_id",
            "product_id",
            "effective_from",
            name=op.f("uq_rate_cards_scope"),
            postgresql_nulls_not_distinct=True,
        ),
        sa.CheckConstraint("amount >= 0", name=op.f("ck_rate_cards_amount")),
        sa.CheckConstraint(
            "priority_surcharge >= 0", name=op.f("ck_rate_cards_priority_surcharge")
        ),
        sa.CheckConstraint("rush_surcharge >= 0", name=op.f("ck_rate_cards_rush_surcharge")),
    )
    company_table("rate_cards")
    op.create_table(
        "promise_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=True),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("promise_hours", sa.BigInteger(), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("promise_rules", account=False),
        *scope_keys("promise_rules"),
        sa.CheckConstraint(
            "promise_hours BETWEEN 1 AND 720", name=op.f("ck_promise_rules_promise_hours")
        ),
    )
    op.create_index(
        "uq_promise_rules_scope",
        "promise_rules",
        ["tenant_id", "client_id", "product_id"],
        unique=True,
        postgresql_where=sa.text("removed_at IS NULL"),
        postgresql_nulls_not_distinct=True,
    )
    company_table("promise_rules")
    op.create_table(
        "order_statuses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("position", sa.BigInteger(), nullable=False),
        sa.Column("pauses_clock", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("needs_reason", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("is_locked", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        *stamps(),
        *company_keys("order_statuses", account=False),
        sa.UniqueConstraint("tenant_id", "code", name=op.f("uq_order_statuses_tenant_id_code")),
        sa.CheckConstraint(
            "kind IN ('main', 'exception', 'terminal')", name=op.f("ck_order_statuses_kind")
        ),
    )
    company_table("order_statuses")
    add_capabilities(*CAPABILITIES)
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_workflow_defaults(t.id) FROM tenants t")
    op.execute(provision("  PERFORM public.install_workflow_defaults(p_id);\n"))


def downgrade() -> None:
    op.execute(provision(""))
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in ("order_statuses", "promise_rules", "rate_cards", "products", "clients"):
        op.drop_table(table)
