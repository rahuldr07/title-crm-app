from importlib import import_module

from alembic import op

revision = "0043"
down_revision = "0040"
branch_labels = None
depends_on = None

SIGNATURE = "install_report_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_report_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.schedules (id, tenant_id, job, local_time, days, time_zone, next_run_at)
  VALUES (gen_random_uuid(), p_tenant, 'reports.purge_exports', '03:30', 127,
    coalesce((SELECT staff_tz FROM public.company_settings WHERE tenant_id = p_tenant),
             'Asia/Kolkata'), now() + interval '1 day')
  ON CONFLICT DO NOTHING;
END
$$
"""
BEFORE = (
    "  PERFORM public.install_workflow_defaults(p_id);\n"
    "  PERFORM public.install_sla_defaults(p_id);\n"
    "  PERFORM public.install_staff_defaults(p_id);\n"
    "  PERFORM public.install_notification_defaults(p_id);\n"
    "  PERFORM public.install_privacy_defaults(p_id);\n"
    "  PERFORM public.install_payroll_defaults(p_id);\n"
)
AFTER = BEFORE + "  PERFORM public.install_report_defaults(p_id);\n"


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def upgrade() -> None:
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_report_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(AFTER))


def downgrade() -> None:
    op.execute(legacy_provision(BEFORE))
    op.execute("DELETE FROM schedules WHERE job = 'reports.purge_exports'")
    op.execute(f"DROP FUNCTION {SIGNATURE}")
