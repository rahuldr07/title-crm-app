import json

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0061"
down_revision = "0060"
branch_labels = None
depends_on = None

WORK = {"orders.move": "own", "orders.work": "own", "quality.rate": "own"}
OLD = {
    "processor": {**WORK, "orders.view": "own"},
    "qc": {**WORK, "orders.view": "own", "quality.view": "department"},
}
NEW = {key: {**grants, "orders.view": "company"} for key, grants in OLD.items()}
TEMPLATE_ROWS = sa.table(
    "role_templates",
    sa.column("key", sa.Text()),
    sa.column("version", sa.BigInteger()),
    sa.column("grants", postgresql.JSONB()),
)
ROLES = sa.table(
    "roles",
    sa.column("id", sa.Uuid()),
    sa.column("is_owner", sa.Boolean()),
    sa.column("template_key", sa.Text()),
    sa.column("template_version", sa.BigInteger()),
)
ROLE_GRANTS = sa.table(
    "role_grants",
    sa.column("role_id", sa.Uuid()),
    sa.column("permission", sa.Text()),
    sa.column("scope", sa.Text()),
)


def jsonb(value: dict[str, str]) -> sa.ColumnElement[object]:
    return sa.cast(sa.literal(json.dumps(value, sort_keys=True)), postgresql.JSONB())


def move(before: dict[str, dict[str, str]], after: dict[str, dict[str, str]], to: int) -> None:
    for key, grants in before.items():
        held = (
            sa.select(sa.func.jsonb_object_agg(ROLE_GRANTS.c.permission, ROLE_GRANTS.c.scope))
            .where(ROLE_GRANTS.c.role_id == ROLES.c.id)
            .scalar_subquery()
        )
        bumped = (
            sa.update(ROLES)
            .where(
                ROLES.c.template_key == key,
                sa.not_(ROLES.c.is_owner),
                held == jsonb(grants),
            )
            .values(template_version=to)
            .returning(ROLES.c.id)
            .cte("bumped")
        )
        op.execute(
            sa.update(ROLE_GRANTS)
            .where(
                ROLE_GRANTS.c.role_id.in_(sa.select(bumped.c.id)),
                ROLE_GRANTS.c.permission == "orders.view",
            )
            .values(scope=after[key]["orders.view"])
        )
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == key)
            .values(grants=jsonb(after[key]), version=to)
        )


def upgrade() -> None:
    move(OLD, NEW, 2)


def downgrade() -> None:
    move(NEW, OLD, 1)
