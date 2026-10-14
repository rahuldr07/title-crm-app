from importlib import import_module

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
VIEWERS = ("admin", "lead")
CAPABILITIES = (
    ("people.view", "See staff records, without pay details", VIEWERS),
    ("people.manage", "Add, change, invite, disable and import staff", ADMIN),
    ("people.pay.view", "See pay details and reveal PAN, UAN, ESIC and bank numbers", ADMIN),
    ("people.pay.manage", "Set pay details, CTC and tax regime", ADMIN),
    ("departments.view", "See departments and who checks whom", VIEWERS),
    ("departments.manage", "Add, change and remove departments", ADMIN),
)
DEFAULTS_SIGNATURE = "install_staff_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_staff_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.departments
    (id, tenant_id, code, name, short_code, pipeline_position, is_builtin)
  SELECT gen_random_uuid(), p_tenant, d.code, d.name, d.short_code, d.position, true
    FROM (VALUES
      ('search', 'Search', 'S', 1),
      ('search_qc', 'Search QC', 'S.Q', 2),
      ('typing', 'Typing', 'T', 3),
      ('typing_qc', 'Typing QC', 'T.Q', 4),
      ('rts', 'RTS', 'RTS', 5)
    ) AS d(code, name, short_code, position)
  ON CONFLICT DO NOTHING;
  UPDATE public.departments q SET qc_of_department_id = s.id
    FROM public.departments s
   WHERE q.tenant_id = p_tenant AND s.tenant_id = p_tenant
     AND q.qc_of_department_id IS NULL
     AND (q.code, s.code) IN (('search_qc', 'search'), ('typing_qc', 'typing'));
END
$$
"""
WORKFLOW = "  PERFORM public.install_workflow_defaults(p_id);\n"
SLA = "  PERFORM public.install_sla_defaults(p_id);\n"
STAFF = "  PERFORM public.install_staff_defaults(p_id);\n"
STATUSES = "'active', 'on_notice', 'left'"
ORIGINS = "'hired', 'added', 'imported'"
REGIMES = "'new', 'old'"
KINDS = (
    "'created', 'changed', 'invited', 'role_changed', 'pay_changed', 'pay_revealed',"
    " 'on_notice', 'left', 'reactivated', 'removed', 'cleanup_marked'"
)
SEALED = ("pan", "aadhaar", "uan", "esic_number", "bank_account")
HIDDEN = (
    *(f"{name}_encrypted" for name in SEALED),
    *(f"{name}_lookup" for name in SEALED),
    "annual_ctc",
    "bank_account_name",
)


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def department_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "department_id"],
        ["departments.tenant_id", "departments.id"],
        name=op.f(f"fk_{table}_tenant_id_department_id_departments"),
    )


def member_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "staff_member_id"],
        ["staff_members.tenant_id", "staff_members.id"],
        name=op.f(f"fk_{table}_tenant_id_staff_member_id_staff_members"),
        ondelete="CASCADE",
    )


def upgrade() -> None:
    op.create_table(
        "departments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("short_code", sa.Text(), nullable=True),
        sa.Column("pipeline_position", sa.BigInteger(), nullable=True),
        sa.Column("qc_of_department_id", sa.Uuid(), nullable=True),
        sa.Column("is_auto_assigned", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("is_builtin", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("departments", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "qc_of_department_id"],
            ["departments.tenant_id", "departments.id"],
            name=op.f("fk_departments_tenant_id_qc_of_department_id_departments"),
        ),
        sa.UniqueConstraint("tenant_id", "code", name=op.f("uq_departments_tenant_id_code")),
        sa.CheckConstraint(
            "code ~ '^[a-z][a-z0-9_]{1,39}$'", name=op.f("ck_departments_code_format")
        ),
        sa.CheckConstraint(
            "pipeline_position BETWEEN 1 AND 99", name=op.f("ck_departments_pipeline_position")
        ),
        sa.CheckConstraint("qc_of_department_id <> id", name=op.f("ck_departments_not_its_own_qc")),
    )
    op.create_index(
        "uq_departments_tenant_id_lower_name",
        "departments",
        ["tenant_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("retired_at IS NULL"),
    )
    op.create_index(
        "uq_departments_pipeline_position",
        "departments",
        ["tenant_id", "pipeline_position"],
        unique=True,
        postgresql_where=sa.text("pipeline_position IS NOT NULL"),
    )
    company_table("departments")
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_staff_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(WORKFLOW + SLA + STAFF))
    op.add_column("roles", sa.Column("description", sa.Text(), nullable=True))
    for table in ("department_members", "grants"):
        op.create_foreign_key(
            op.f(f"fk_{table}_tenant_id_department_id_departments"),
            table,
            "departments",
            ["tenant_id", "department_id"],
            ["tenant_id", "id"],
        )
    op.create_table(
        "staff_members",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=True),
        sa.Column("full_name", sa.Text(), nullable=False),
        sa.Column("work_email", sa.Text(), nullable=True),
        sa.Column(
            "employment_status", sa.Text(), server_default=sa.text("'active'"), nullable=False
        ),
        sa.Column("employee_code", sa.Text(), nullable=True),
        sa.Column("origin", sa.Text(), nullable=False),
        sa.Column("candidate_id", sa.Uuid(), nullable=True),
        sa.Column("phone_e164", sa.Text(), nullable=True),
        sa.Column("personal_email", sa.Text(), nullable=True),
        sa.Column("address_note", sa.Text(), nullable=True),
        sa.Column("emergency_contact_name", sa.Text(), nullable=True),
        sa.Column("emergency_contact_relation", sa.Text(), nullable=True),
        sa.Column("emergency_contact_phone_e164", sa.Text(), nullable=True),
        sa.Column("born_on", sa.Date(), nullable=True),
        sa.Column("joined_on", sa.Date(), nullable=False),
        sa.Column("left_on", sa.Date(), nullable=True),
        sa.Column("leaving_reason_note", sa.Text(), nullable=True),
        sa.Column(
            "daily_target_count", sa.BigInteger(), server_default=sa.text("10"), nullable=False
        ),
        sa.Column("cleanup_requested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cleanup_done_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("staff_members", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "account_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_staff_members_tenant_id_account_id_accounts"),
        ),
        sa.CheckConstraint(
            f"employment_status IN ({STATUSES})", name=op.f("ck_staff_members_employment_status")
        ),
        sa.CheckConstraint(f"origin IN ({ORIGINS})", name=op.f("ck_staff_members_origin")),
        sa.CheckConstraint(
            "(employment_status = 'left') = (left_on IS NOT NULL)",
            name=op.f("ck_staff_members_left_on"),
        ),
        sa.CheckConstraint(
            "daily_target_count BETWEEN 0 AND 200", name=op.f("ck_staff_members_daily_target")
        ),
        sa.CheckConstraint(
            "phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'", name=op.f("ck_staff_members_phone")
        ),
        sa.CheckConstraint(
            "emergency_contact_phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'",
            name=op.f("ck_staff_members_emergency_phone"),
        ),
    )
    op.create_index(
        "uq_staff_members_tenant_id_account_id",
        "staff_members",
        ["tenant_id", "account_id"],
        unique=True,
        postgresql_where=sa.text("account_id IS NOT NULL"),
    )
    op.create_index(
        "uq_staff_members_tenant_id_work_email",
        "staff_members",
        ["tenant_id", "work_email"],
        unique=True,
        postgresql_where=sa.text("work_email IS NOT NULL"),
    )
    op.create_index(
        "uq_staff_members_tenant_id_employee_code",
        "staff_members",
        ["tenant_id", "employee_code"],
        unique=True,
        postgresql_where=sa.text("employee_code IS NOT NULL"),
    )
    op.create_index(
        "uq_staff_members_tenant_id_candidate_id",
        "staff_members",
        ["tenant_id", "candidate_id"],
        unique=True,
        postgresql_where=sa.text("candidate_id IS NOT NULL"),
    )
    op.create_index(
        "ix_staff_members_tenant_id_employment_status",
        "staff_members",
        ["tenant_id", "employment_status"],
    )
    company_table("staff_members")
    op.create_table(
        "staff_departments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=False),
        *stamps(),
        *company_keys("staff_departments", account=False),
        member_key("staff_departments"),
        department_key("staff_departments"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            "department_id",
            name=op.f("uq_staff_departments_tenant_id_staff_member_id_department_id"),
        ),
    )
    op.create_index("ix_staff_departments_department_id", "staff_departments", ["department_id"])
    company_table("staff_departments")
    op.create_table(
        "staff_pay_details",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        *[
            sa.Column(f"{name}_{kind}", sa.LargeBinary(), nullable=True)
            for name in SEALED
            for kind in ("encrypted", "lookup")
        ],
        sa.Column("bank_ifsc", sa.Text(), nullable=True),
        sa.Column("bank_account_name", sa.Text(), nullable=True),
        sa.Column("tax_regime", sa.Text(), server_default=sa.text("'new'"), nullable=False),
        sa.Column("annual_ctc", sa.Numeric(14, 2), server_default=sa.text("0"), nullable=False),
        sa.Column("ctc_effective_on", sa.Date(), nullable=False),
        *stamps(),
        *company_keys("staff_pay_details", account=False),
        member_key("staff_pay_details"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            name=op.f("uq_staff_pay_details_tenant_id_staff_member_id"),
        ),
        sa.CheckConstraint(
            "bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'", name=op.f("ck_staff_pay_details_ifsc")
        ),
        sa.CheckConstraint(
            f"tax_regime IN ({REGIMES})", name=op.f("ck_staff_pay_details_tax_regime")
        ),
        sa.CheckConstraint("annual_ctc >= 0", name=op.f("ck_staff_pay_details_annual_ctc")),
    )
    for name in ("pan", "aadhaar", "uan", "esic_number"):
        op.create_index(
            f"uq_staff_pay_details_{name}_lookup",
            "staff_pay_details",
            ["tenant_id", f"{name}_lookup"],
            unique=True,
            postgresql_where=sa.text(f"{name}_lookup IS NOT NULL"),
        )
    op.create_index(
        "ix_staff_pay_details_bank_account_lookup",
        "staff_pay_details",
        ["tenant_id", "bank_account_lookup"],
    )
    company_table("staff_pay_details", exclude=HIDDEN)
    op.create_table(
        "staff_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column(
            "data",
            postgresql.JSONB(),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("staff_events", account=False),
        member_key("staff_events"),
        sa.ForeignKeyConstraint(
            ["tenant_id", "actor_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_staff_events_tenant_id_actor_id_accounts"),
        ),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_staff_events_kind")),
    )
    op.create_index(
        "ix_staff_events_tenant_id_staff_member_id_occurred_at",
        "staff_events",
        ["tenant_id", "staff_member_id", "occurred_at"],
    )
    enable_tenant_rls("staff_events")
    grant_app("staff_events", "append")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in ("staff_events", "staff_pay_details", "staff_departments", "staff_members"):
        op.drop_table(table)
    for table in ("grants", "department_members"):
        op.drop_constraint(
            op.f(f"fk_{table}_tenant_id_department_id_departments"), table, type_="foreignkey"
        )
    op.drop_column("roles", "description")
    op.execute(legacy_provision(WORKFLOW + SLA))
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    op.drop_table("departments")
