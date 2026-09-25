from datetime import datetime

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_table, enable_tenant_rls, grant_app
from titlecrm.core.orm import APP_ROLE

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

PLATFORM_ONLY = """
  IF current_setting('app.scope', true) IS DISTINCT FROM 'platform' THEN
    RAISE EXCEPTION '% runs only in the platform scope', '{name}' USING ERRCODE = '42501';
  END IF;
"""

FUNCTIONS = {
    "claim_due_schedules(timestamptz, integer)": """
CREATE FUNCTION claim_due_schedules(p_now timestamptz, p_limit integer) RETURNS SETOF schedules
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT * FROM public.schedules WHERE next_run_at <= p_now
    ORDER BY next_run_at LIMIT p_limit FOR UPDATE SKIP LOCKED;
END
$$
""",
    "advance_schedule(uuid, timestamptz)": """
CREATE FUNCTION advance_schedule(p_id uuid, p_next timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
{guard}
  UPDATE public.schedules SET next_run_at = p_next, updated_at = now() WHERE id = p_id;
END
$$
""",
    "count_unhandled_events(timestamptz)": """
CREATE FUNCTION count_unhandled_events(p_before timestamptz) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
{guard}
  RETURN (SELECT count(*) FROM public.inbound_events
    WHERE handled_at IS NULL AND created_at < p_before);
END
$$
""",
}


def stamps() -> list[sa.Column[datetime]]:
    return [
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
    ]


def upgrade() -> None:
    op.create_table(
        "schedules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("job", sa.Text(), nullable=False),
        sa.Column("local_time", sa.Time(), nullable=False),
        sa.Column("days", sa.BigInteger(), nullable=False),
        sa.Column("time_zone", sa.Text(), nullable=False),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        sa.CheckConstraint("days BETWEEN 1 AND 127", name=op.f("ck_schedules_days")),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_schedules_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_schedules")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_schedules_tenant_id_id")),
        sa.UniqueConstraint("tenant_id", "job", name=op.f("uq_schedules_tenant_id_job")),
    )
    company_table("schedules")
    op.create_table(
        "inbound_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("event_id", sa.Text(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("handled_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_inbound_events_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_inbound_events")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_inbound_events_tenant_id_id")),
        sa.UniqueConstraint(
            "tenant_id",
            "provider",
            "event_id",
            name=op.f("uq_inbound_events_tenant_id_provider_event_id"),
        ),
    )
    op.create_index(
        "ix_inbound_events_unhandled",
        "inbound_events",
        ["tenant_id", "created_at"],
        postgresql_where=sa.text("handled_at IS NULL"),
    )
    enable_tenant_rls("inbound_events")
    grant_app("inbound_events", "crud")
    for signature, body in FUNCTIONS.items():
        name = signature.split("(")[0]
        op.execute(body.format(guard=PLATFORM_ONLY.format(name=name)))
        op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO {APP_ROLE}")


def downgrade() -> None:
    for signature in FUNCTIONS:
        op.execute(f"DROP FUNCTION {signature}")
    op.drop_table("inbound_events")
    op.drop_table("schedules")
