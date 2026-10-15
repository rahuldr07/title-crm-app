import sqlalchemy as sa
from alembic import op

revision = "0044"
down_revision = "0041"
branch_labels = None
depends_on = None

GUARD_RUN = """
CREATE OR REPLACE FUNCTION guard_pay_run() RETURNS trigger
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
    OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id
    OR (OLD.status = 'published' AND NEW.published_by_id IS DISTINCT FROM OLD.published_by_id)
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
GUARD_RUN_BEFORE = """
CREATE OR REPLACE FUNCTION guard_pay_run() RETURNS trigger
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


def upgrade() -> None:
    op.add_column("payroll_rates", sa.Column("edited_by_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_payroll_rates_tenant_id_edited_by_id_accounts"),
        "payroll_rates",
        "accounts",
        ["tenant_id", "edited_by_id"],
        ["tenant_id", "id"],
    )
    op.execute(GUARD_RUN)


def downgrade() -> None:
    op.execute(GUARD_RUN_BEFORE)
    op.drop_constraint(
        op.f("fk_payroll_rates_tenant_id_edited_by_id_accounts"),
        "payroll_rates",
        type_="foreignkey",
    )
    op.drop_column("payroll_rates", "edited_by_id")
