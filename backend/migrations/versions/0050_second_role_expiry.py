from alembic import op

from migrations.helpers import create_definer

revision = "0050"
down_revision = "0049"
branch_labels = None
depends_on = None

SIGNATURE = "expired_role_members()"
EXPIRED = """
CREATE FUNCTION expired_role_members() RETURNS TABLE (tenant_id uuid)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY
    SELECT DISTINCT m.tenant_id FROM public.role_members m
     WHERE m.ends_at IS NOT NULL AND m.ends_at <= now()
     ORDER BY m.tenant_id;
END
$$
"""


def upgrade() -> None:
    create_definer(SIGNATURE, EXPIRED, platform_only=True)
    op.create_index(
        "ix_role_members_ends_at",
        "role_members",
        ["ends_at"],
        postgresql_where="ends_at IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_index("ix_role_members_ends_at", "role_members")
    op.execute(f"DROP FUNCTION {SIGNATURE}")
