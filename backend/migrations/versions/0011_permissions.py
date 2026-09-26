import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    create_definer,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)
from titlecrm.core.orm import APP_ROLE

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

APPROVERS = ("lead", "admin")
ADMIN = ("admin",)
CAPABILITIES = (
    ("permissions.view", "See who holds each permission and why", ADMIN),
    ("permissions.manage", "Change grants, roles and department members", ADMIN),
    ("audit.view", "Read the audit log", ADMIN),
    ("auth.sessions.revoke", "Sign out every session of another account", ADMIN),
    ("auth.accounts.invite", "Invite people and resend their invitations", ADMIN),
    ("leave.approve", "Approve leave requests", APPROVERS),
    ("attendance.approve_overtime", "Approve overtime claims", APPROVERS),
    ("attendance.approve_corrections", "Approve attendance corrections", APPROVERS),
    ("attendance.approve_swaps", "Approve shift swaps", APPROVERS),
    ("loans.approve", "Approve loans and advances", ADMIN),
    ("payroll.approve", "Approve pay runs", ADMIN),
    ("payroll.publish", "Publish payslips", ADMIN),
)
INSTALL_SIGNATURE = "install_default_roles(uuid)"
INSTALL = """
CREATE FUNCTION install_default_roles(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.roles (id, tenant_id, key, name) VALUES
    (gen_random_uuid(), p_tenant, 'admin', 'Company admin'),
    (gen_random_uuid(), p_tenant, 'lead', 'Lead'),
    (gen_random_uuid(), p_tenant, 'staff', 'Staff')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.grants (id, tenant_id, capability, effect, role_id)
    SELECT gen_random_uuid(), r.tenant_id, c.key, 'allow', r.id
      FROM public.capabilities c JOIN public.roles r ON r.key = ANY (c.default_roles)
     WHERE r.tenant_id = p_tenant
  ON CONFLICT DO NOTHING;
END
$$
"""
PROVISION = """
CREATE OR REPLACE FUNCTION provision_tenant(p_id uuid, p_slug text, p_name text) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'platform' THEN
    RAISE EXCEPTION 'provision_tenant runs only in the platform scope' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.tenants (id, slug, name, status) VALUES (p_id, p_slug, p_name, 'active');
  {install}
  RETURN p_id;
END
$$
"""
SOURCES = """
CREATE VIEW capability_sources WITH (security_invoker = true) AS
  SELECT s.tenant_id, s.account_id, s.capability, s.effect, s.via, s.subject_id
    FROM (
      SELECT g.tenant_id, g.account_id, g.capability, g.effect, 'person' AS via,
             g.account_id AS subject_id
        FROM public.grants g WHERE g.account_id IS NOT NULL
      UNION ALL
      SELECT g.tenant_id, m.account_id, g.capability, g.effect, 'role', g.role_id
        FROM public.grants g
        JOIN public.role_members m ON m.tenant_id = g.tenant_id AND m.role_id = g.role_id
      UNION ALL
      SELECT g.tenant_id, m.account_id, g.capability, g.effect, 'department', g.department_id
        FROM public.grants g JOIN public.department_members m
          ON m.tenant_id = g.tenant_id AND m.department_id = g.department_id
    ) s
    JOIN public.accounts a
      ON a.tenant_id = s.tenant_id AND a.id = s.account_id AND a.status = 'active'
"""
EFFECTIVE = """
CREATE VIEW effective_capabilities WITH (security_invoker = true) AS
  SELECT tenant_id, account_id, capability
    FROM public.capability_sources
   GROUP BY tenant_id, account_id, capability
  HAVING bool_and(effect = 'allow')
"""
EXTEND_SIGNATURE = "extend_audit_partitions(integer)"
EXTEND = """
CREATE FUNCTION extend_audit_partitions(p_months integer) RETURNS bigint
{header}
AS $$
DECLARE
  month date;
  part text;
  lower_at timestamptz;
  upper_at timestamptz;
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'platform' THEN
    RAISE EXCEPTION 'extend_audit_partitions runs only in the platform scope'
      USING ERRCODE = '42501';
  END IF;
  IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 24 THEN
    RAISE EXCEPTION 'months must be between 1 and 24' USING ERRCODE = '22023';
  END IF;
  FOR month IN SELECT generate_series(date_trunc('month', now()),
      date_trunc('month', now()) + make_interval(months => p_months), interval '1 month')::date
  LOOP
    part := 'audit_log_' || to_char(month, 'YYYY_MM');
    lower_at := month::timestamp AT TIME ZONE 'UTC';
    upper_at := (month + interval '1 month')::timestamp AT TIME ZONE 'UTC';
    CONTINUE WHEN to_regclass('public.' || quote_ident(part)) IS NOT NULL;
    CONTINUE WHEN EXISTS (
      SELECT FROM public.audit_log_default WHERE at >= lower_at AND at < upper_at
    );
    EXECUTE format('CREATE TABLE public.%I (LIKE public.audit_log INCLUDING DEFAULTS)', part);
    EXECUTE format(
      'ALTER TABLE public.audit_log ATTACH PARTITION public.%I FOR VALUES FROM (%L) TO (%L)',
      part, lower_at, upper_at
    );
  END LOOP;
  RETURN (SELECT count(*) FROM public.audit_log_default);
END
$$
"""
INDEXES = {
    "ix_audit_log_tenant_id_at_id": ["tenant_id", "at", "id"],
    "ix_audit_log_tenant_id_table_name_row_id": ["tenant_id", "table_name", "row_id"],
}


def members(table: str, subject: str, *extra: sa.Constraint) -> None:
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column(subject, sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        *stamps(),
        *company_keys(table),
        *extra,
        sa.UniqueConstraint(
            "tenant_id",
            subject,
            "account_id",
            name=op.f(f"uq_{table}_tenant_id_{subject}_account_id"),
        ),
    )
    op.create_index(f"ix_{table}_account_id", table, ["account_id"])
    company_table(table)


def to_role(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "role_id"],
        ["roles.tenant_id", "roles.id"],
        name=op.f(f"fk_{table}_tenant_id_role_id_roles"),
        ondelete="CASCADE",
    )


def upgrade() -> None:
    op.create_table(
        "capabilities",
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "default_roles",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
        *stamps(),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_capabilities")),
    )
    grant_app("capabilities", "read")
    op.create_table(
        "roles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.Text(), nullable=True),
        sa.Column("name", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("roles", account=False),
        sa.CheckConstraint("key IN ('admin', 'lead', 'staff')", name=op.f("ck_roles_key")),
        sa.UniqueConstraint("tenant_id", "key", name=op.f("uq_roles_tenant_id_key")),
        sa.UniqueConstraint("tenant_id", "name", name=op.f("uq_roles_tenant_id_name")),
    )
    company_table("roles")
    members("role_members", "role_id", to_role("role_members"))
    members("department_members", "department_id")
    op.create_table(
        "grants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("capability", sa.Text(), nullable=False),
        sa.Column("effect", sa.Text(), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=True),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("account_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("grants"),
        to_role("grants"),
        sa.ForeignKeyConstraint(
            ["capability"], ["capabilities.key"], name=op.f("fk_grants_capability_capabilities")
        ),
        sa.CheckConstraint("effect IN ('allow', 'deny')", name=op.f("ck_grants_effect")),
        sa.CheckConstraint(
            "num_nonnulls(role_id, department_id, account_id) = 1",
            name=op.f("ck_grants_one_subject"),
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "capability",
            "role_id",
            "department_id",
            "account_id",
            name=op.f("uq_grants_subject"),
            postgresql_nulls_not_distinct=True,
        ),
    )
    for column in ("role_id", "department_id", "account_id"):
        op.create_index(f"ix_grants_{column}", "grants", [column])
    company_table("grants")
    op.create_table(
        "permission_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("detail", postgresql.JSONB(), nullable=False),
        *stamps(),
        *company_keys("permission_events", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "actor_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_permission_events_tenant_id_actor_id_accounts"),
        ),
    )
    enable_tenant_rls("permission_events")
    grant_app("permission_events", "append")
    add_capabilities(*CAPABILITIES)
    op.execute(INSTALL)
    op.execute(f"REVOKE ALL ON FUNCTION {INSTALL_SIGNATURE} FROM PUBLIC")
    op.execute(
        "SELECT install_default_roles(t.id) FROM tenants t"
        " WHERE NOT EXISTS (SELECT FROM roles r WHERE r.tenant_id = t.id)"
    )
    op.execute(PROVISION.replace("{install}", "PERFORM public.install_default_roles(p_id);"))
    op.execute(SOURCES)
    op.execute(EFFECTIVE)
    op.execute(f"GRANT SELECT ON capability_sources, effective_capabilities TO {APP_ROLE}")
    for name, columns in INDEXES.items():
        op.create_index(name, "audit_log", columns)
    create_definer(EXTEND_SIGNATURE, EXTEND, anonymous_only=False)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {EXTEND_SIGNATURE}")
    for name in INDEXES:
        op.drop_index(name, "audit_log")
    op.execute("DROP VIEW effective_capabilities")
    op.execute("DROP VIEW capability_sources")
    op.execute(PROVISION.replace("{install}", ""))
    op.execute(f"DROP FUNCTION {INSTALL_SIGNATURE}")
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in ("permission_events", "grants", "department_members", "role_members", "roles"):
        op.drop_table(table)
    op.drop_table("capabilities")
