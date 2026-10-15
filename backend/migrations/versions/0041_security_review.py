from importlib import import_module

import sqlalchemy as sa
from alembic import op

from migrations.helpers import create_definer

revision = "0041"
down_revision = "0043"
branch_labels = None
depends_on = None

SESSION_SIGNATURE = "session_by_token(bytea)"
START_SIGNATURE = "start_impersonation(uuid, uuid, bytea, text, integer, inet, text, text)"
STATUS_SIGNATURE = "platform_set_status(uuid, text)"
INDEX = "uq_data_requests_open_subject"
LIVE_GRANT = """
      AND (s.impersonation IS NULL OR EXISTS (
        SELECT 1 FROM public.support_access_grants g
        WHERE g.tenant_id = s.tenant_id AND g.revoked_at IS NULL AND g.expires_at > now()))
      AND (s.impersonation IS NULL OR EXISTS (
        SELECT 1 FROM public.tenants home
        WHERE home.id = (s.impersonation ->> 'tenant')::uuid AND home.status = 'active'))"""
SESSION_TAIL = (
    "          AND staff.id = (s.impersonation ->> 'by')::uuid AND staff.status = 'active'));"
)
LOCK_BEFORE = "  SELECT max(g.expires_at) INTO v_grant FROM public.support_access_grants g"
LOCK_AFTER = """  PERFORM 1 FROM public.support_access_grants g
    WHERE g.tenant_id = p_tenant AND g.revoked_at IS NULL AND g.expires_at > now()
    FOR SHARE;
  SELECT max(g.expires_at) INTO v_grant FROM public.support_access_grants g"""
PLATFORM_CHECK = "  SELECT t.status, t.deletion_confirmed_at INTO was, confirmed"
PLATFORM_REFUSE = """  IF EXISTS (
    SELECT 1 FROM public.tenants t WHERE t.id = p_tenant AND t.is_platform
  ) THEN
    RAISE EXCEPTION 'the platform company cannot be suspended' USING ERRCODE = '22023';
  END IF;
  SELECT t.status, t.deletion_confirmed_at INTO was, confirmed"""


def security():
    return import_module("migrations.versions.0035_security")


def offboarding():
    return import_module("migrations.versions.0040_company_export_and_offboarding")


def session_body() -> str:
    base = security().SESSION
    return base.replace(SESSION_TAIL, SESSION_TAIL[:-1] + LIVE_GRANT + ";")


def start_body() -> str:
    base = security().START
    return base.replace(LOCK_BEFORE, LOCK_AFTER)


def status_body() -> str:
    base = offboarding().STATUS
    assert PLATFORM_CHECK in base
    return base.replace(PLATFORM_CHECK, PLATFORM_REFUSE)


def upgrade() -> None:
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, session_body())
    op.execute(f"DROP FUNCTION {START_SIGNATURE}")
    create_definer(START_SIGNATURE, start_body(), anonymous_only=False)
    op.execute(f"DROP FUNCTION {STATUS_SIGNATURE}")
    create_definer(STATUS_SIGNATURE, status_body(), platform_only=True)
    op.execute(
        "UPDATE data_requests d SET status = 'cancelled' WHERE d.status = 'open' AND EXISTS ("
        " SELECT 1 FROM data_requests o WHERE o.status = 'open' AND o.tenant_id = d.tenant_id"
        " AND o.kind = d.kind"
        " AND o.subject_account_id IS NOT DISTINCT FROM d.subject_account_id"
        " AND o.subject_staff_member_id IS NOT DISTINCT FROM d.subject_staff_member_id"
        " AND (o.filed_at, o.id) < (d.filed_at, d.id))"
    )
    op.create_index(
        INDEX,
        "data_requests",
        ["tenant_id", "kind", "subject_account_id", "subject_staff_member_id"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
        postgresql_nulls_not_distinct=True,
    )


def downgrade() -> None:
    op.drop_index(INDEX, "data_requests")
    op.execute(f"DROP FUNCTION {STATUS_SIGNATURE}")
    create_definer(STATUS_SIGNATURE, offboarding().STATUS, platform_only=True)
    op.execute(f"DROP FUNCTION {START_SIGNATURE}")
    create_definer(START_SIGNATURE, security().START, anonymous_only=False)
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, security().SESSION)
