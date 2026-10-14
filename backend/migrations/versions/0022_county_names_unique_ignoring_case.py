import sqlalchemy as sa
from alembic import op

revision = "0022"
down_revision = "0019"
branch_labels = None
depends_on = None

OLD = "uq_counties_tenant_id_state_name"
NEW = "uq_counties_tenant_id_state_lower_name"
TIDY = """
UPDATE counties SET name = btrim(regexp_replace(name, '\\s+', ' ', 'g'))
WHERE name <> btrim(regexp_replace(name, '\\s+', ' ', 'g'))
"""
SEPARATE = """
UPDATE counties SET name = counties.name || ' (' || ranked.place || ')'
FROM (
  SELECT id, row_number() OVER (
    PARTITION BY tenant_id, state, lower(name) ORDER BY created_at, id
  ) AS place
  FROM counties
) AS ranked
WHERE counties.id = ranked.id AND ranked.place > 1
"""


def upgrade() -> None:
    op.execute(TIDY)
    op.execute(SEPARATE)
    op.drop_constraint(OLD, "counties", type_="unique")
    op.create_index(
        op.f(NEW),
        "counties",
        ["tenant_id", "state", sa.text("lower(name)")],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index(op.f(NEW), table_name="counties")
    op.create_unique_constraint(OLD, "counties", ["tenant_id", "state", "name"])
