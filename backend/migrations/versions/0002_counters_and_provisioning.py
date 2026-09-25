import sqlalchemy as sa
from alembic import op

from migrations.helpers import enable_tenant_rls, grant_app
from titlecrm.core.orm import APP_ROLE

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

PROVISION = """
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
  RETURN p_id;
END
$$
"""


def upgrade() -> None:
    op.create_table(
        "tenant_counters",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("value", sa.BigInteger(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("kind IN ('order', 'invoice')", name=op.f("ck_tenant_counters_kind")),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_tenant_counters_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tenant_counters")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_tenant_counters_tenant_id_id")),
        sa.UniqueConstraint("tenant_id", "kind", name=op.f("uq_tenant_counters_tenant_id_kind")),
    )
    enable_tenant_rls("tenant_counters")
    grant_app("tenant_counters", "crud")
    op.execute(PROVISION)
    op.execute("REVOKE ALL ON FUNCTION provision_tenant(uuid, text, text) FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION provision_tenant(uuid, text, text) TO {APP_ROLE}")


def downgrade() -> None:
    op.execute("DROP FUNCTION provision_tenant(uuid, text, text)")
    op.drop_table("tenant_counters")
