import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0082"
down_revision = "0081"
branch_labels = None
depends_on = None

READ_ALL = "orders.read_all"
KEY = "lead"
TEMPLATE_ROWS = sa.table(
    "role_templates",
    sa.column("key", sa.Text()),
    sa.column("version", sa.BigInteger()),
    sa.column("grants", postgresql.JSONB()),
)

FOLLOWED = """
WITH followed AS (
    SELECT r.id, r.tenant_id FROM roles r
    WHERE r.template_key = :key AND r.template_version = :version AND NOT r.is_owner
    AND (SELECT jsonb_object_agg(g.permission, g.scope) FROM role_grants g WHERE g.role_id = r.id)
      = (SELECT t.grants FROM role_templates t WHERE t.key = :key AND t.version = :version)
), changed AS (
"""
WIDEN = """
    INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)
    SELECT gen_random_uuid(), tenant_id, id, 'orders.read_all', 'company' FROM followed
    ON CONFLICT DO NOTHING RETURNING 1
"""
NARROW = """
    DELETE FROM role_grants
    WHERE permission = 'orders.read_all' AND role_id IN (SELECT id FROM followed) RETURNING 1
"""
BUMP = """
)
UPDATE roles SET template_version = :to WHERE id IN (SELECT id FROM followed)
"""


def move(version: int, to: int, widen: bool) -> None:
    op.execute(
        sa.text(FOLLOWED + (WIDEN if widen else NARROW) + BUMP).bindparams(
            key=KEY, version=version, to=to
        )
    )


def template(to: int, read_all: bool) -> None:
    grants = TEMPLATE_ROWS.c.grants
    if read_all:
        grants = grants.op("||")(sa.func.jsonb_build_object(READ_ALL, "company"))
    else:
        grants = grants.op("-")(READ_ALL)
    op.execute(
        sa.update(TEMPLATE_ROWS).where(TEMPLATE_ROWS.c.key == KEY).values(grants=grants, version=to)
    )


def upgrade() -> None:
    move(1, 2, True)
    template(2, True)


def downgrade() -> None:
    move(2, 1, False)
    template(1, False)
