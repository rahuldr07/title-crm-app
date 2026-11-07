from alembic import op

from titlecrm.core.orm import APP_ROLE

revision = "0049"
down_revision = "0048"
branch_labels = None
depends_on = None

SOURCES = """
CREATE VIEW grant_sources WITH (security_invoker = true) AS
  SELECT m.tenant_id, m.account_id, m.role_id, m.is_primary, m.ends_at, r.is_owner,
         g.permission, g.scope
    FROM public.role_members m
    JOIN public.accounts a
      ON a.tenant_id = m.tenant_id AND a.id = m.account_id AND a.status = 'active'
    JOIN public.roles r ON r.tenant_id = m.tenant_id AND r.id = m.role_id
    LEFT JOIN LATERAL (
      SELECT rg.permission, rg.scope FROM public.role_grants rg
       WHERE NOT r.is_owner AND rg.tenant_id = r.tenant_id AND rg.role_id = r.id
      UNION ALL
      (SELECT DISTINCT ON (ps.permission) ps.permission, ps.scope
         FROM public.permission_scopes ps
        WHERE r.is_owner
        ORDER BY ps.permission,
                 array_position(ARRAY['own', 'department', 'company'], ps.scope) DESC)
    ) g ON true
   WHERE m.ends_at IS NULL OR m.ends_at > now()
"""
EFFECTIVE = """
CREATE VIEW effective_grants WITH (security_invoker = true) AS
  SELECT tenant_id, account_id, permission,
         (ARRAY['own', 'department', 'company'])
           [max(array_position(ARRAY['own', 'department', 'company'], scope))] AS scope
    FROM public.grant_sources
   WHERE permission IS NOT NULL
   GROUP BY tenant_id, account_id, permission
"""
INSTALL = """
CREATE OR REPLACE FUNCTION install_default_roles(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.roles (id, tenant_id, key, name, is_owner, template_key, template_version,
                            reviewed_at)
    SELECT gen_random_uuid(), p_tenant, v.key, v.name, v.key = 'admin', t.key, t.version, now()
      FROM (VALUES ('admin', 'Company admin', NULL), ('lead', 'Lead', 'lead'),
                   ('staff', 'Staff', 'processor')) AS v (key, name, template)
      LEFT JOIN public.role_templates t ON t.key = v.template
  ON CONFLICT DO NOTHING;
  INSERT INTO public.role_grants (id, tenant_id, role_id, permission, scope)
    SELECT gen_random_uuid(), r.tenant_id, r.id, g.key, g.value
      FROM public.roles r
      JOIN public.role_templates t ON t.key = r.template_key
      CROSS JOIN LATERAL jsonb_each_text(t.grants) AS g
     WHERE r.tenant_id = p_tenant AND r.key IN ('lead', 'staff')
  ON CONFLICT DO NOTHING;
END
$$
"""
PREVIOUS = """
CREATE OR REPLACE FUNCTION install_default_roles(p_tenant uuid) RETURNS void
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


def upgrade() -> None:
    op.execute(SOURCES)
    op.execute(EFFECTIVE)
    op.execute(f"GRANT SELECT ON grant_sources, effective_grants TO {APP_ROLE}")
    op.execute(INSTALL)


def downgrade() -> None:
    op.execute(PREVIOUS)
    op.execute("DROP VIEW effective_grants")
    op.execute("DROP VIEW grant_sources")
