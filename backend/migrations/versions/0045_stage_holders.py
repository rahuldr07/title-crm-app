import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import CAPABILITIES, GRANTS, ROLES, add_capabilities, remove_capabilities

revision = "0045"
down_revision = "0044"
branch_labels = None
depends_on = None

EVERYONE = ("admin", "lead", "staff")
WIDENED = ("orders.move", "quality.rate")
OWN = ("orders.move.own", "quality.rate.own")


def default_roles(roles: list[str]) -> None:
    op.execute(
        sa.update(CAPABILITIES)
        .where(CAPABILITIES.c.key.in_(WIDENED))
        .values(
            default_roles=sa.cast(
                postgresql.array(roles, type_=sa.Text()), postgresql.ARRAY(sa.Text())
            )
        )
    )


def upgrade() -> None:
    add_capabilities(
        ("orders.move.own", "Move an order on from a stage you hold", EVERYONE),
        ("quality.rate.own", "Rate the stage your QC stage checks", EVERYONE),
    )
    op.execute(
        "INSERT INTO grants (id, tenant_id, capability, effect, role_id, department_id, account_id)"
        " SELECT gen_random_uuid(), tenant_id, capability || '.own', effect, role_id,"
        " department_id, account_id FROM grants"
        " WHERE capability IN ('orders.move', 'quality.rate') AND effect = 'allow'"
        " ON CONFLICT DO NOTHING"
    )
    default_roles(["admin", "lead"])
    leads = (
        sa.select(
            sa.func.gen_random_uuid(),
            ROLES.c.tenant_id,
            CAPABILITIES.c.key,
            sa.literal("allow"),
            ROLES.c.id,
        )
        .join_from(CAPABILITIES, ROLES, ROLES.c.key == "lead")
        .where(CAPABILITIES.c.key.in_(WIDENED))
    )
    op.execute(
        postgresql.insert(GRANTS)
        .from_select(["id", "tenant_id", "capability", "effect", "role_id"], leads)
        .on_conflict_do_nothing()
    )


def downgrade() -> None:
    lead_roles = sa.select(ROLES.c.id).where(ROLES.c.key == "lead")
    op.execute(
        sa.delete(GRANTS).where(GRANTS.c.capability.in_(WIDENED), GRANTS.c.role_id.in_(lead_roles))
    )
    default_roles(["admin"])
    remove_capabilities(*OWN)
