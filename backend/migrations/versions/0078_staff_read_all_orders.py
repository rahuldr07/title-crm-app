from datetime import date

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import add_capabilities, remove_capabilities

revision = "0078"
down_revision = "0077"
branch_labels = None
depends_on = None

READ_ALL = "orders.read_all"
VIEW = "orders.view"
ADDED = date(2026, 11, 20)
KEYS = ("processor", "qc")
CATALOGUE = sa.table(
    "permission_catalogue",
    sa.column("key", sa.Text()),
    sa.column("area", sa.Text()),
    sa.column("level", sa.Text()),
    sa.column("sensitive", sa.Boolean()),
    sa.column("needs_passkey", sa.Boolean()),
    sa.column("added_in", sa.Date()),
)
SCOPES = sa.table(
    "permission_scopes", sa.column("permission", sa.Text()), sa.column("scope", sa.Text())
)
TEMPLATE_ROWS = sa.table(
    "role_templates",
    sa.column("key", sa.Text()),
    sa.column("version", sa.BigInteger()),
    sa.column("grants", postgresql.JSONB()),
)
ROLE_GRANTS = sa.table(
    "role_grants",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("role_id", sa.Uuid()),
    sa.column("permission", sa.Text()),
    sa.column("scope", sa.Text()),
)


FOLLOWED = """
WITH followed AS (
    SELECT r.id, r.tenant_id FROM roles r
    WHERE r.template_key = :key AND r.template_version = :version AND NOT r.is_owner
    AND (SELECT jsonb_object_agg(g.permission, g.scope) FROM role_grants g WHERE g.role_id = r.id)
      = (SELECT t.grants FROM role_templates t WHERE t.key = :key AND t.version = :version)
), seen AS (
    UPDATE role_grants SET scope = :seen
    WHERE permission = 'orders.view' AND role_id IN (SELECT id FROM followed)
    RETURNING 1
), others AS (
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


def move(version: int, to: int, seen: str, widen: bool) -> None:
    for key in KEYS:
        op.execute(
            sa.text(FOLLOWED + (WIDEN if widen else NARROW) + BUMP).bindparams(
                key=key, version=version, to=to, seen=seen
            )
        )


def template(key: str, to: int, view: str, read_all: bool) -> None:
    changed = sa.func.jsonb_build_object(VIEW, view)
    grants = TEMPLATE_ROWS.c.grants.op("||")(changed)
    if read_all:
        grants = grants.op("||")(sa.func.jsonb_build_object(READ_ALL, "company"))
    else:
        grants = grants.op("-")(READ_ALL)
    op.execute(
        sa.update(TEMPLATE_ROWS).where(TEMPLATE_ROWS.c.key == key).values(grants=grants, version=to)
    )


def upgrade() -> None:
    add_capabilities((READ_ALL, "See every order read-only, with no prices", ()))
    op.execute(
        postgresql.insert(CATALOGUE)
        .values(
            key=READ_ALL,
            area="orders",
            level="switch",
            sensitive=True,
            needs_passkey=False,
            added_in=ADDED,
        )
        .on_conflict_do_nothing()
    )
    op.execute(
        postgresql.insert(SCOPES)
        .values([{"permission": READ_ALL, "scope": "company"}])
        .on_conflict_do_nothing()
    )
    move(2, 3, "own", True)
    for key in KEYS:
        template(key, 3, "own", True)


def downgrade() -> None:
    move(3, 2, "company", False)
    for key in KEYS:
        template(key, 2, "company", False)
    op.execute(sa.delete(ROLE_GRANTS).where(ROLE_GRANTS.c.permission == READ_ALL))
    op.execute(sa.delete(SCOPES).where(SCOPES.c.permission == READ_ALL))
    op.execute(sa.delete(CATALOGUE).where(CATALOGUE.c.key == READ_ALL))
    remove_capabilities(READ_ALL)
