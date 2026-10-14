from decimal import Decimal
from importlib import import_module
from uuid import UUID

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0037"
down_revision = "0035"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    ("payroll.view", "See pay runs, payslips, the register and the cost of a month", ADMIN),
    (
        "payroll.manage",
        "Prepare pay runs, change statutory rates and pay settings, run full and final",
        ADMIN,
    ),
    ("payslips.own", "See your own published payslips", ("admin", "lead", "staff")),
)
KINDS = (
    "'pf', 'esi', 'professional_tax', 'tds_new', 'tds_old', 'gratuity', 'labour_code', 'overtime'"
)
DEFAULTS_SIGNATURE = "install_payroll_defaults(uuid)"
JSONB = postgresql.JSONB()

PF_OLD = (
    '{"wage_ceiling": "15000", "employee_bps": 1200, "employer_bps": 1200, "eps_bps": 833,'
    ' "edli_bps": 50, "admin_bps": 50, "due_day": 15}'
)
PF_NEW = PF_OLD.replace('"15000"', '"25000"')
ESI = (
    '{"wage_ceiling": "21000", "employee_bps": 75, "employer_bps": 325,'
    ' "period_starts": [4, 10], "due_day": 15}'
)
KARNATAKA = (
    '{"slabs": [{"from": "0", "amount": "0"}, {"from": "25000", "amount": "200",'
    ' "february": "300"}], "due_day": 20}'
)
TELANGANA = (
    '{"slabs": [{"from": "0", "amount": "0"}, {"from": "15000.01", "amount": "150"},'
    ' {"from": "20000.01", "amount": "200"}], "due_day": 10}'
)
NEW_SLABS = (
    '[{"upto": "400000", "rate_bps": 0}, {"upto": "800000", "rate_bps": 500},'
    ' {"upto": "1200000", "rate_bps": 1000}, {"upto": "1600000", "rate_bps": 1500},'
    ' {"upto": "2000000", "rate_bps": 2000}, {"upto": "2400000", "rate_bps": 2500},'
    ' {"upto": null, "rate_bps": 3000}]'
)
OLD_SLABS = (
    '[{"upto": "250000", "rate_bps": 0}, {"upto": "500000", "rate_bps": 500},'
    ' {"upto": "1000000", "rate_bps": 2000}, {"upto": null, "rate_bps": 3000}]'
)


def tax(regime: str, names: tuple[str, str, str]) -> str:
    new = regime == "new"
    section, form, certificate = names
    return (
        f'{{"standard_deduction": "{75000 if new else 50000}",'
        f' "slabs": {NEW_SLABS if new else OLD_SLABS},'
        f' "rebate_limit": "{1200000 if new else 500000}",'
        f' "marginal_relief": {"true" if new else "false"}, "cess_bps": 400,'
        f' "allows_declared": {"false" if new else "true"},'
        f' "section": "{section}", "return_form": "{form}", "certificate_form": "{certificate}",'
        ' "due_day": 7}'
    )


BEFORE_NAMES = ("192", "Form 24Q", "Form 16")
AFTER_NAMES = ("392", "Form 138", "Form 130")
GRATUITY = (
    '{"min_years": 5, "fixed_term_min_years": 1, "days_per_year": 15, "divisor": 26,'
    ' "ceiling": "2000000", "round_up_after_months": 6}'
)

SEEDS: tuple[tuple[str, str | None, str, str, str], ...] = (
    (
        "pf",
        None,
        "2014-09-01",
        PF_OLD,
        "EPFO wage ceiling of Rs 15,000 before 17 Sep 2026. Rates 12% employee, 12% employer"
        " (8.33% pension), EDLI 0.5%, administration 0.5%.",
    ),
    (
        "pf",
        None,
        "2026-09-17",
        PF_NEW,
        "EPFO wage ceiling raised to Rs 25,000 from 17 Sep 2026.",
    ),
    (
        "esi",
        None,
        "2019-01-01",
        ESI,
        "ESIC wage ceiling Rs 21,000. Employee 0.75%, employer 3.25%. Coverage is fixed for the"
        " contribution period (Apr to Sep, Oct to Mar).",
    ),
    (
        "professional_tax",
        "Karnataka",
        "2025-04-01",
        KARNATAKA,
        "Karnataka exempts salaries under Rs 25,000 a month; Rs 200 a month and Rs 300 in"
        " February above it.",
    ),
    (
        "professional_tax",
        "Telangana",
        "2000-01-01",
        TELANGANA,
        "Telangana slabs: nil to Rs 15,000, Rs 150 to Rs 20,000, Rs 200 above. The owner's"
        " deduction sheet (29 Sep 2026) leaves Rs 20,000 to Rs 22,000 and the edges open.",
    ),
    (
        "tds_new",
        None,
        "2025-04-01",
        tax("new", BEFORE_NAMES),
        "New regime FY 2025-26 under section 192 of the Income-tax Act 1961 (Form 24Q, Form 16).",
    ),
    (
        "tds_new",
        None,
        "2026-04-01",
        tax("new", AFTER_NAMES),
        "New regime from 1 Apr 2026 under section 392 of the Income-tax Act 2025 (Form 138,"
        " Form 130).",
    ),
    (
        "tds_old",
        None,
        "2025-04-01",
        tax("old", BEFORE_NAMES),
        "Old regime FY 2025-26 under section 192 (Form 24Q, Form 16).",
    ),
    (
        "tds_old",
        None,
        "2026-04-01",
        tax("old", AFTER_NAMES),
        "Old regime from 1 Apr 2026 under section 392 of the Income-tax Act 2025.",
    ),
    (
        "gratuity",
        None,
        "2025-11-21",
        GRATUITY,
        "Code on Social Security: 5 years of service, 1 year for fixed-term staff; 15/26 of last"
        " basic per completed year, ceiling Rs 20 lakh.",
    ),
    (
        "labour_code",
        None,
        "2025-11-21",
        '{"floor_bps": 5000}',
        "Labour Codes in force since 21 Nov 2025: wages are at least 50% of remuneration.",
    ),
    (
        "overtime",
        None,
        "2025-11-21",
        '{"minimum_bps": 20000}',
        "Code on Wages section 14: overtime is at least twice the normal rate.",
    ),
)


def values_sql() -> str:
    rows = [
        "(gen_random_uuid(), p_tenant, '{}', {}, DATE '{}', '{}'::jsonb, '{}')".format(
            kind,
            "NULL" if state is None else f"'{state}'",
            day,
            body.replace("'", "''"),
            note.replace("'", "''"),
        )
        for kind, state, day, body, note in SEEDS
    ]
    return ",\n      ".join(rows)


DEFAULTS = """
CREATE FUNCTION install_payroll_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.payroll_rates
    (id, tenant_id, kind, state_name, effective_on, settings, source_note)
  VALUES
      {values}
  ON CONFLICT DO NOTHING;
  INSERT INTO public.payroll_structures (id, tenant_id, effective_on)
    VALUES (gen_random_uuid(), p_tenant, DATE '2020-01-01')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.payroll_settings (id, tenant_id, state)
    VALUES (
      gen_random_uuid(), p_tenant,
      coalesce(
        (SELECT home_state FROM public.company_settings WHERE tenant_id = p_tenant), 'Karnataka'
      )
    )
  ON CONFLICT DO NOTHING;
END
$$
""".replace("{values}", values_sql())
BEFORE = (
    "  PERFORM public.install_workflow_defaults(p_id);\n"
    "  PERFORM public.install_sla_defaults(p_id);\n"
    "  PERFORM public.install_staff_defaults(p_id);\n"
    "  PERFORM public.install_notification_defaults(p_id);\n"
    "  PERFORM public.install_privacy_defaults(p_id);\n"
)
AFTER = BEFORE + "  PERFORM public.install_payroll_defaults(p_id);\n"

GUARD_RUN = """
CREATE FUNCTION guard_pay_run() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'an approved pay run is frozen' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status = 'published' THEN
      RAISE EXCEPTION 'a draft pay run cannot be published' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'approved' AND NEW.status = 'published' AND EXISTS (
    SELECT FROM public.payroll_payslips p
    WHERE p.tenant_id = NEW.tenant_id AND p.run_id = NEW.id AND NOT EXISTS (
      SELECT FROM public.payroll_documents d
      WHERE d.tenant_id = p.tenant_id AND d.payslip_id = p.id
    )
  ) THEN
    RAISE EXCEPTION 'every payslip needs its document before the run is published'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.period_month IS DISTINCT FROM OLD.period_month
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
    OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id
    OR NEW.rate_sources IS DISTINCT FROM OLD.rate_sources
    OR NEW.settings_used IS DISTINCT FROM OLD.settings_used
    OR NEW.totals IS DISTINCT FROM OLD.totals
    OR NEW.payslip_count IS DISTINCT FROM OLD.payslip_count
    OR (OLD.status = 'published' AND NEW.status IS DISTINCT FROM OLD.status)
    OR (OLD.status = 'published' AND NEW.published_at IS DISTINCT FROM OLD.published_at)
    OR (OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'published'))
  THEN
    RAISE EXCEPTION 'an approved pay run is frozen' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$
"""
GUARD_SLIPS = """
CREATE FUNCTION guard_payslip() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'a payslip snapshot is frozen' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.payroll_runs r
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.run_id AND r.status = 'draft'
  ) THEN
    RAISE EXCEPTION 'payslips are written only while their run is still a draft'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$
"""
GUARD_DOCUMENTS = """
CREATE FUNCTION guard_payslip_document() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'a payslip document is frozen' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$
"""
GUARD_ADJUSTMENT = """
CREATE FUNCTION guard_pay_adjustment() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  owner_tenant uuid;
  owner_run uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    owner_tenant := OLD.tenant_id;
    owner_run := OLD.run_id;
  ELSE
    owner_tenant := NEW.tenant_id;
    owner_run := NEW.run_id;
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.payroll_runs r
    WHERE r.tenant_id = owner_tenant AND r.id = owner_run AND r.status = 'draft'
  ) THEN
    RAISE EXCEPTION 'the adjustments of an approved pay run are frozen' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$
"""
GUARD_SETTLEMENT = """
CREATE FUNCTION guard_settlement() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'an approved settlement is frozen' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' AND (
    NEW.staff_member_id IS DISTINCT FROM OLD.staff_member_id
    OR NEW.last_working_on IS DISTINCT FROM OLD.last_working_on
    OR NEW.inputs IS DISTINCT FROM OLD.inputs
    OR NEW.lines IS DISTINCT FROM OLD.lines
    OR NEW.outputs IS DISTINCT FROM OLD.outputs
    OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
    OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
    OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id
    OR (OLD.status = 'paid' AND NEW.status IS DISTINCT FROM OLD.status)
    OR (OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'paid'))
  ) THEN
    RAISE EXCEPTION 'an approved settlement is frozen' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$
"""


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def base() -> list[sa.Column[UUID]]:
    return [
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
    ]


def member_key(table: str, column: str = "staff_member_id") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["staff_members.tenant_id", "staff_members.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_staff_members"),
    )


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def run_key(table: str, column: str = "run_id") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["payroll_runs.tenant_id", "payroll_runs.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_payroll_runs"),
    )


def money(name: str, *, nullable: bool = False) -> sa.Column[Decimal]:
    return sa.Column(name, sa.Numeric(14, 2), nullable=nullable)


def upgrade() -> None:
    op.create_table(
        "payroll_rates",
        *base(),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("state_name", sa.Text(), nullable=True),
        sa.Column("effective_on", sa.Date(), nullable=False),
        sa.Column("settings", JSONB, nullable=False),
        sa.Column("source_note", sa.Text(), nullable=False),
        sa.Column("confirm_with_ca", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confirmed_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("payroll_rates", account=False),
        account_key("payroll_rates", "confirmed_by_id"),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_payroll_rates_kind")),
        sa.CheckConstraint(
            "(kind = 'professional_tax') = (state_name IS NOT NULL)",
            name=op.f("ck_payroll_rates_state"),
        ),
        sa.CheckConstraint(
            "jsonb_typeof(settings) = 'object'", name=op.f("ck_payroll_rates_settings")
        ),
        sa.CheckConstraint(
            "confirm_with_ca = (confirmed_at IS NULL)", name=op.f("ck_payroll_rates_confirmed")
        ),
    )
    op.create_index(
        "uq_payroll_rates_tenant_id_kind_state_name_effective_on",
        "payroll_rates",
        ["tenant_id", "kind", "state_name", "effective_on"],
        unique=True,
        postgresql_nulls_not_distinct=True,
    )
    company_table("payroll_rates")
    op.create_table(
        "payroll_structures",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=True),
        sa.Column("effective_on", sa.Date(), nullable=False),
        sa.Column("basic_bps", sa.BigInteger(), server_default=sa.text("5000"), nullable=False),
        sa.Column(
            "hra_bps_of_basic", sa.BigInteger(), server_default=sa.text("4000"), nullable=False
        ),
        sa.Column(
            "gratuity_bps_of_basic", sa.BigInteger(), server_default=sa.text("481"), nullable=False
        ),
        sa.Column(
            "pf_on_full_basic", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "salary_credit_day", sa.BigInteger(), server_default=sa.text("7"), nullable=False
        ),
        *stamps(),
        *company_keys("payroll_structures", account=False),
        member_key("payroll_structures"),
        sa.CheckConstraint(
            "basic_bps BETWEEN 0 AND 10000", name=op.f("ck_payroll_structures_basic")
        ),
        sa.CheckConstraint(
            "hra_bps_of_basic BETWEEN 0 AND 10000", name=op.f("ck_payroll_structures_hra")
        ),
        sa.CheckConstraint(
            "gratuity_bps_of_basic BETWEEN 0 AND 10000",
            name=op.f("ck_payroll_structures_gratuity"),
        ),
        sa.CheckConstraint(
            "salary_credit_day BETWEEN 1 AND 28", name=op.f("ck_payroll_structures_credit_day")
        ),
    )
    op.create_index(
        "uq_payroll_structures_scope",
        "payroll_structures",
        ["tenant_id", "staff_member_id", "effective_on"],
        unique=True,
        postgresql_nulls_not_distinct=True,
    )
    company_table("payroll_structures")
    op.create_table(
        "payroll_settings",
        *base(),
        sa.Column("version", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("state", sa.Text(), nullable=False),
        sa.Column("days_basis", sa.Text(), server_default=sa.text("'calendar'"), nullable=False),
        sa.Column("fixed_days", sa.BigInteger(), server_default=sa.text("26"), nullable=False),
        sa.Column("overtime_base", sa.Text(), server_default=sa.text("'gross'"), nullable=False),
        sa.Column(
            "standard_day_minutes", sa.BigInteger(), server_default=sa.text("480"), nullable=False
        ),
        sa.Column("encash_leave", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "encashment_divisor", sa.BigInteger(), server_default=sa.text("26"), nullable=False
        ),
        *stamps(),
        *company_keys("payroll_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_payroll_settings_tenant_id")),
        sa.CheckConstraint(
            "days_basis IN ('calendar', 'fixed')", name=op.f("ck_payroll_settings_days_basis")
        ),
        sa.CheckConstraint(
            "fixed_days BETWEEN 20 AND 31", name=op.f("ck_payroll_settings_fixed_days")
        ),
        sa.CheckConstraint(
            "overtime_base IN ('gross', 'basic')", name=op.f("ck_payroll_settings_overtime_base")
        ),
        sa.CheckConstraint(
            "standard_day_minutes BETWEEN 240 AND 720", name=op.f("ck_payroll_settings_day")
        ),
        sa.CheckConstraint(
            "encashment_divisor BETWEEN 20 AND 31", name=op.f("ck_payroll_settings_divisor")
        ),
        sa.CheckConstraint(
            "length(state) BETWEEN 1 AND 64", name=op.f("ck_payroll_settings_state")
        ),
    )
    company_table("payroll_settings")
    op.create_table(
        "payroll_declarations",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("financial_year", sa.BigInteger(), nullable=False),
        money("amount"),
        *stamps(),
        *company_keys("payroll_declarations", account=False),
        member_key("payroll_declarations"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            "financial_year",
            name=op.f("uq_payroll_declarations_tenant_id_staff_member_id_financial_year"),
        ),
        sa.CheckConstraint("amount >= 0", name=op.f("ck_payroll_declarations_amount")),
        sa.CheckConstraint(
            "financial_year BETWEEN 2000 AND 2200", name=op.f("ck_payroll_declarations_year")
        ),
    )
    company_table("payroll_declarations")
    op.create_table(
        "payroll_runs",
        *base(),
        sa.Column("period_month", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("approved_by_id", sa.Uuid(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_by_id", sa.Uuid(), nullable=True),
        sa.Column("rate_sources", JSONB, nullable=True),
        sa.Column("settings_used", JSONB, nullable=True),
        sa.Column("totals", JSONB, nullable=True),
        sa.Column("payslip_count", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("payroll_runs", account=False),
        account_key("payroll_runs", "approved_by_id"),
        account_key("payroll_runs", "published_by_id"),
        account_key("payroll_runs", "created_by_id"),
        sa.UniqueConstraint(
            "tenant_id", "period_month", name=op.f("uq_payroll_runs_tenant_id_period_month")
        ),
        sa.CheckConstraint(
            "period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name=op.f("ck_payroll_runs_period")
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'approved', 'published')", name=op.f("ck_payroll_runs_status")
        ),
        sa.CheckConstraint(
            "(status = 'draft') = (approved_at IS NULL AND approved_by_id IS NULL)",
            name=op.f("ck_payroll_runs_approved"),
        ),
        sa.CheckConstraint(
            "(status = 'published') = (published_at IS NOT NULL AND published_by_id IS NOT NULL)",
            name=op.f("ck_payroll_runs_published"),
        ),
        sa.CheckConstraint(
            "(status = 'draft') = (totals IS NULL)", name=op.f("ck_payroll_runs_totals")
        ),
    )
    op.execute(GUARD_RUN)
    op.execute(
        "CREATE TRIGGER guard_pay_run BEFORE UPDATE OR DELETE ON payroll_runs"
        " FOR EACH ROW EXECUTE FUNCTION guard_pay_run()"
    )
    company_table("payroll_runs")
    op.create_table(
        "payroll_adjustments",
        *base(),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("label", sa.Text(), nullable=False),
        money("amount"),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("payroll_adjustments", account=False),
        run_key("payroll_adjustments"),
        member_key("payroll_adjustments"),
        account_key("payroll_adjustments", "created_by_id"),
        sa.CheckConstraint(
            "kind IN ('arrears', 'reimbursement', 'deduction')",
            name=op.f("ck_payroll_adjustments_kind"),
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_payroll_adjustments_amount")),
        sa.CheckConstraint(
            "length(label) BETWEEN 1 AND 80", name=op.f("ck_payroll_adjustments_label")
        ),
    )
    op.create_index(
        "ix_payroll_adjustments_tenant_id_run_id", "payroll_adjustments", ["tenant_id", "run_id"]
    )
    op.execute(GUARD_ADJUSTMENT)
    op.execute(
        "CREATE TRIGGER guard_pay_adjustment BEFORE INSERT OR UPDATE OR DELETE"
        " ON payroll_adjustments FOR EACH ROW EXECUTE FUNCTION guard_pay_adjustment()"
    )
    company_table("payroll_adjustments")
    op.create_table(
        "payroll_payslips",
        *base(),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("revision", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("period_month", sa.Text(), nullable=False),
        sa.Column("lop_days", sa.Numeric(5, 2), nullable=False),
        money("gross"),
        money("total_deductions"),
        money("reimbursed"),
        money("net_pay"),
        money("tds"),
        money("employer_cost"),
        sa.Column("esi_covered", sa.Boolean(), nullable=False),
        sa.Column("esi_period_start", sa.Date(), nullable=False),
        sa.Column("inputs", JSONB, nullable=False),
        sa.Column("outputs", JSONB, nullable=False),
        sa.Column("statutory", JSONB, nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("payroll_payslips", account=False),
        run_key("payroll_payslips"),
        member_key("payroll_payslips"),
        account_key("payroll_payslips", "created_by_id"),
        sa.UniqueConstraint(
            "tenant_id",
            "run_id",
            "staff_member_id",
            "revision",
            name=op.f("uq_payroll_payslips_tenant_id_run_id_staff_member_id_revision"),
        ),
        sa.CheckConstraint(
            "period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name=op.f("ck_payroll_payslips_period")
        ),
    )
    op.create_index(
        "ix_payroll_payslips_tenant_id_staff_member_id_period_month",
        "payroll_payslips",
        ["tenant_id", "staff_member_id", "period_month"],
    )
    op.execute(GUARD_SLIPS)
    op.execute(
        "CREATE TRIGGER guard_payslip BEFORE INSERT OR UPDATE OR DELETE ON payroll_payslips"
        " FOR EACH ROW EXECUTE FUNCTION guard_payslip()"
    )
    company_table("payroll_payslips", access="append")
    op.create_table(
        "payroll_documents",
        *base(),
        sa.Column("payslip_id", sa.Uuid(), nullable=False),
        sa.Column("format", sa.Text(), server_default=sa.text("'structured'"), nullable=False),
        sa.Column("pdf_state", sa.Text(), server_default=sa.text("'deferred'"), nullable=False),
        sa.Column("document", JSONB, nullable=False),
        *stamps(),
        *company_keys("payroll_documents", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "payslip_id"],
            ["payroll_payslips.tenant_id", "payroll_payslips.id"],
            name=op.f("fk_payroll_documents_tenant_id_payslip_id_payroll_payslips"),
        ),
        sa.UniqueConstraint(
            "tenant_id", "payslip_id", name=op.f("uq_payroll_documents_tenant_id_payslip_id")
        ),
        sa.CheckConstraint("format IN ('structured')", name=op.f("ck_payroll_documents_format")),
        sa.CheckConstraint(
            "pdf_state IN ('deferred')", name=op.f("ck_payroll_documents_pdf_state")
        ),
    )
    op.execute(GUARD_DOCUMENTS)
    op.execute(
        "CREATE TRIGGER guard_payslip_document BEFORE INSERT OR UPDATE OR DELETE"
        " ON payroll_documents FOR EACH ROW EXECUTE FUNCTION guard_payslip_document()"
    )
    company_table("payroll_documents", access="append")
    op.create_table(
        "payroll_settlements",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("last_working_on", sa.Date(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("inputs", JSONB, nullable=False),
        sa.Column("lines", JSONB, nullable=False),
        sa.Column("outputs", JSONB, nullable=False),
        money("net_amount"),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("approved_by_id", sa.Uuid(), nullable=True),
        sa.Column("paid_on", sa.Date(), nullable=True),
        sa.Column("paid_by_id", sa.Uuid(), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("payroll_settlements", account=False),
        member_key("payroll_settlements"),
        account_key("payroll_settlements", "approved_by_id"),
        account_key("payroll_settlements", "paid_by_id"),
        account_key("payroll_settlements", "created_by_id"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            name=op.f("uq_payroll_settlements_tenant_id_staff_member_id"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'approved', 'paid')", name=op.f("ck_payroll_settlements_status")
        ),
        sa.CheckConstraint(
            "(status = 'draft') = (approved_at IS NULL AND approved_by_id IS NULL)",
            name=op.f("ck_payroll_settlements_approved"),
        ),
        sa.CheckConstraint(
            "(status = 'paid') = (paid_on IS NOT NULL AND paid_by_id IS NOT NULL)",
            name=op.f("ck_payroll_settlements_paid"),
        ),
    )
    op.execute(GUARD_SETTLEMENT)
    op.execute(
        "CREATE TRIGGER guard_settlement BEFORE UPDATE OR DELETE ON payroll_settlements"
        " FOR EACH ROW EXECUTE FUNCTION guard_settlement()"
    )
    company_table("payroll_settlements")
    op.create_table(
        "payroll_exports",
        *base(),
        sa.Column("run_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("period", sa.Text(), nullable=False),
        sa.Column("row_count", sa.BigInteger(), nullable=False),
        money("total", nullable=True),
        sa.Column("checksum", sa.Text(), nullable=False),
        sa.Column("generated_by_id", sa.Uuid(), nullable=True),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("payroll_exports", account=False),
        run_key("payroll_exports"),
        account_key("payroll_exports", "generated_by_id"),
        sa.CheckConstraint(
            "kind IN ('bank_file', 'ecr', 'esi', 'form_138')", name=op.f("ck_payroll_exports_kind")
        ),
    )
    company_table("payroll_exports", access="append")
    add_capabilities(*CAPABILITIES)
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_payroll_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(AFTER))


def downgrade() -> None:
    op.execute(legacy_provision(BEFORE))
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in (
        "payroll_exports",
        "payroll_settlements",
        "payroll_documents",
        "payroll_payslips",
        "payroll_adjustments",
        "payroll_runs",
        "payroll_declarations",
        "payroll_settings",
        "payroll_structures",
        "payroll_rates",
    ):
        op.drop_table(table)
    for function in (
        "guard_settlement",
        "guard_pay_adjustment",
        "guard_payslip_document",
        "guard_payslip",
        "guard_pay_run",
    ):
        op.execute(f"DROP FUNCTION {function}()")
