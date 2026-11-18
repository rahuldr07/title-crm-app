from importlib import import_module

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_keys, company_table, stamps

revision = "0063"
down_revision = "0062"
branch_labels = None
depends_on = None

STAGES = "'search', 'search_qc', 'typing', 'typing_qc', 'rts'"
WORKFLOW_SEED = """
  UPDATE public.order_statuses s SET waiting_on = w.waiting_on
    FROM (VALUES
      ('doc_req', 'client'), ('clarification', 'client'), ('eff_date', 'county'),
      ('hold', 'lead'), ('fee_approval', 'client')
    ) AS w(code, waiting_on)
   WHERE s.tenant_id = p_tenant AND s.code = w.code AND s.waiting_on IS NULL;
  INSERT INTO public.waiting_rules (id, tenant_id, status_id, stage, who)
  SELECT gen_random_uuid(), p_tenant, s.id, st.stage, 'holder'
    FROM public.order_statuses s
   CROSS JOIN (VALUES ('search'), ('search_qc')) AS st(stage)
   WHERE s.tenant_id = p_tenant
     AND s.code IN ('hold', 'doc_req', 'clarification', 'eff_date', 'fee_approval')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.workflow_settings (id, tenant_id, version, scale_words)
  VALUES (gen_random_uuid(), p_tenant, 1,
          ARRAY['Critical', 'Non critical', 'MIS', 'Average', 'Good'])
  ON CONFLICT DO NOTHING;
"""
STAFF_SEED = """
  INSERT INTO public.stage_access (id, tenant_id, stage, department_id, access)
  SELECT gen_random_uuid(), p_tenant, d.code, d.id, 'works'
    FROM public.departments d
   WHERE d.tenant_id = p_tenant AND d.retired_at IS NULL
     AND d.code IN ('search', 'search_qc', 'typing', 'typing_qc', 'rts')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.stage_access (id, tenant_id, stage, department_id, access)
  SELECT gen_random_uuid(), p_tenant, s.code, q.id, 'sees'
    FROM public.departments q
    JOIN public.departments s ON s.tenant_id = q.tenant_id AND s.id = q.qc_of_department_id
   WHERE q.tenant_id = p_tenant AND q.retired_at IS NULL
     AND s.code IN ('search', 'search_qc', 'typing', 'typing_qc', 'rts')
  ON CONFLICT DO NOTHING;
"""
EVERY_COMPANY = """
DO $$
DECLARE
  p_tenant uuid;
BEGIN
  FOR p_tenant IN SELECT id FROM public.tenants LOOP
{body}  END LOOP;
END
$$
"""


def original(name: str) -> str:
    found = import_module(f"migrations.versions.{name}").DEFAULTS
    return found.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION")


def grown(name: str, seed: str) -> str:
    found = original(name)
    if found.count("END\n$$") != 1:
        raise ValueError(f"{name} has no single END $$ to grow the seed into")
    return found.replace("END\n$$", f"{seed}END\n$$")


def add_check(table: str, name: str, expression: str) -> None:
    op.execute(
        f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_{name} CHECK ({expression}) NOT VALID"
    )
    op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT ck_{table}_{name}")


def stage_check(table: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(f"stage IN ({STAGES})", name=op.f(f"ck_{table}_stage"))


def upgrade() -> None:
    op.add_column("order_statuses", sa.Column("waiting_on", sa.Text(), nullable=True))
    op.add_column(
        "order_statuses", sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True)
    )
    add_check("order_statuses", "waiting_on", "waiting_on IN ('client', 'county', 'lead')")
    op.create_table(
        "waiting_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("status_id", sa.Uuid(), nullable=False),
        sa.Column("stage", sa.Text(), nullable=False),
        sa.Column("who", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("waiting_rules", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "status_id"],
            ["order_statuses.tenant_id", "order_statuses.id"],
            name=op.f("fk_waiting_rules_tenant_id_status_id_order_statuses"),
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "status_id",
            "stage",
            name=op.f("uq_waiting_rules_tenant_id_status_id_stage"),
        ),
        stage_check("waiting_rules"),
        sa.CheckConstraint("who IN ('holder', 'department')", name=op.f("ck_waiting_rules_who")),
    )
    company_table("waiting_rules")
    op.create_table(
        "stage_access",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("stage", sa.Text(), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=False),
        sa.Column("access", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("stage_access", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "department_id"],
            ["departments.tenant_id", "departments.id"],
            name=op.f("fk_stage_access_tenant_id_department_id_departments"),
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "stage",
            "department_id",
            name=op.f("uq_stage_access_tenant_id_stage_department_id"),
        ),
        stage_check("stage_access"),
        sa.CheckConstraint("access IN ('works', 'sees')", name=op.f("ck_stage_access_access")),
    )
    company_table("stage_access")
    op.create_table(
        "workflow_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("scale_words", postgresql.ARRAY(sa.Text()), nullable=False),
        *stamps(),
        *company_keys("workflow_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_workflow_settings_tenant_id")),
        sa.CheckConstraint(
            "cardinality(scale_words) = 5", name=op.f("ck_workflow_settings_scale_words")
        ),
    )
    company_table("workflow_settings")
    op.execute(grown("0016_clients_rates_and_sla", WORKFLOW_SEED))
    op.execute(grown("0023_people_departments_roles", STAFF_SEED))
    op.execute(EVERY_COMPANY.format(body=WORKFLOW_SEED + STAFF_SEED))


def downgrade() -> None:
    op.execute(original("0023_people_departments_roles"))
    op.execute(original("0016_clients_rates_and_sla"))
    for table in ("workflow_settings", "stage_access", "waiting_rules"):
        op.drop_table(table)
    op.execute("ALTER TABLE order_statuses DROP CONSTRAINT ck_order_statuses_waiting_on")
    op.drop_column("order_statuses", "retired_at")
    op.drop_column("order_statuses", "waiting_on")
