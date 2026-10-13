from importlib import import_module

import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

DEFAULTS_SIGNATURE = "install_sla_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_sla_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.sla_settings (id, tenant_id)
    VALUES (gen_random_uuid(), p_tenant)
    ON CONFLICT DO NOTHING;
END
$$
"""
WORKFLOW = "  PERFORM public.install_workflow_defaults(p_id);\n"
SLA = "  PERFORM public.install_sla_defaults(p_id);\n"
CLOCK_MODES = "'always', 'business_hours'"
TIERS = "'standard', 'priority', 'rush'"
SHARES = ("search_bps", "search_qc_bps", "typing_bps", "typing_qc_bps", "rts_bps")
TOTAL = " + ".join(SHARES)


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def upgrade() -> None:
    op.create_table(
        "sla_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("clock_mode", sa.Text(), server_default=sa.text("'always'"), nullable=False),
        sa.Column("business_start", sa.Time(), server_default=sa.text("'09:00'"), nullable=False),
        sa.Column("business_end", sa.Time(), server_default=sa.text("'18:00'"), nullable=False),
        sa.Column(
            "business_weekdays",
            sa.ARRAY(sa.BigInteger()),
            server_default=sa.text("'{1,2,3,4,5}'"),
            nullable=False,
        ),
        sa.Column("buffer_bps", sa.BigInteger(), server_default=sa.text("1000"), nullable=False),
        sa.Column("at_risk_bps", sa.BigInteger(), server_default=sa.text("8000"), nullable=False),
        sa.Column("search_bps", sa.BigInteger(), server_default=sa.text("5000"), nullable=False),
        sa.Column("search_qc_bps", sa.BigInteger(), server_default=sa.text("1100"), nullable=False),
        sa.Column("typing_bps", sa.BigInteger(), server_default=sa.text("2500"), nullable=False),
        sa.Column("typing_qc_bps", sa.BigInteger(), server_default=sa.text("1000"), nullable=False),
        sa.Column("rts_bps", sa.BigInteger(), server_default=sa.text("400"), nullable=False),
        *stamps(),
        *company_keys("sla_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_sla_settings_tenant_id")),
        sa.CheckConstraint(
            f"clock_mode IN ({CLOCK_MODES})", name=op.f("ck_sla_settings_clock_mode")
        ),
        sa.CheckConstraint(
            "business_start < business_end", name=op.f("ck_sla_settings_business_hours")
        ),
        sa.CheckConstraint(
            "cardinality(business_weekdays) BETWEEN 1 AND 7"
            " AND business_weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::bigint[]",
            name=op.f("ck_sla_settings_business_weekdays"),
        ),
        sa.CheckConstraint(
            "buffer_bps BETWEEN 0 AND 5000", name=op.f("ck_sla_settings_buffer_bps")
        ),
        sa.CheckConstraint(
            "at_risk_bps BETWEEN 1 AND 10000", name=op.f("ck_sla_settings_at_risk_bps")
        ),
        sa.CheckConstraint(f"{TOTAL} = 10000", name=op.f("ck_sla_settings_shares_total")),
        *[
            sa.CheckConstraint(f"{name} BETWEEN 0 AND 10000", name=op.f(f"ck_sla_settings_{name}"))
            for name in SHARES
        ],
    )
    company_table("sla_settings")
    op.create_table(
        "product_budget_splits",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("tier", sa.Text(), nullable=True),
        *[sa.Column(name, sa.BigInteger(), nullable=False) for name in SHARES],
        *stamps(),
        *company_keys("product_budget_splits", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "product_id"],
            ["products.tenant_id", "products.id"],
            name=op.f("fk_product_budget_splits_tenant_id_product_id_products"),
        ),
        sa.CheckConstraint(f"tier IN ({TIERS})", name=op.f("ck_product_budget_splits_tier")),
        sa.CheckConstraint(
            "product_id IS NOT NULL OR tier IS NOT NULL",
            name=op.f("ck_product_budget_splits_scope"),
        ),
        sa.CheckConstraint(f"{TOTAL} = 10000", name=op.f("ck_product_budget_splits_shares_total")),
        *[
            sa.CheckConstraint(
                f"{name} BETWEEN 0 AND 10000", name=op.f(f"ck_product_budget_splits_{name}")
            )
            for name in SHARES
        ],
    )
    op.create_index(
        "uq_product_budget_splits_scope",
        "product_budget_splits",
        ["tenant_id", "product_id", "tier"],
        unique=True,
        postgresql_nulls_not_distinct=True,
    )
    company_table("product_budget_splits")
    op.add_column("order_stages", sa.Column("checkpoint_at", sa.DateTime(timezone=True)))
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_sla_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(WORKFLOW + SLA))


def downgrade() -> None:
    op.execute(legacy_provision(WORKFLOW))
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    op.drop_column("order_stages", "checkpoint_at")
    op.drop_table("product_budget_splits")
    op.drop_table("sla_settings")
