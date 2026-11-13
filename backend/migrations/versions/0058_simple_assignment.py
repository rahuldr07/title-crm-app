import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0058"
down_revision = "0057"
branch_labels = None
depends_on = None

ONE_DEPARTMENT = "uq_staff_departments_tenant_id_staff_member_id"
EACH_DEPARTMENT = "uq_staff_departments_tenant_id_staff_member_id_department_id"
KEEP_FIRST_DEPARTMENT = """
DELETE FROM staff_departments held USING (
  SELECT m.id, row_number() OVER (
    PARTITION BY m.tenant_id, m.staff_member_id
    ORDER BY d.pipeline_position NULLS LAST, d.created_at, d.id
  ) AS place
  FROM staff_departments m
  JOIN departments d ON d.tenant_id = m.tenant_id AND d.id = m.department_id
) ranked
WHERE ranked.id = held.id AND ranked.place > 1
"""
MATCH_ACCOUNT_DEPARTMENTS = """
DELETE FROM department_members held USING staff_members s
WHERE s.tenant_id = held.tenant_id AND s.account_id = held.account_id
  AND NOT EXISTS (
    SELECT 1 FROM staff_departments m
    WHERE m.tenant_id = held.tenant_id AND m.staff_member_id = s.id
      AND m.department_id = held.department_id
  )
"""
DROP_UNUSABLE_RULES = """
DELETE FROM assignment_rules
WHERE kind = 'prefer'
  OR ((county_id IS NOT NULL OR state IS NOT NULL)
    AND stage IS NULL AND client_id IS NULL AND product_id IS NULL)
"""
SWITCH_OFF_PLACE_RULES = """
UPDATE assignment_rules SET enabled = false WHERE county_id IS NOT NULL OR state IS NOT NULL
"""


def one_department() -> None:
    op.execute(KEEP_FIRST_DEPARTMENT)
    op.execute(MATCH_ACCOUNT_DEPARTMENTS)
    op.drop_constraint(op.f(EACH_DEPARTMENT), "staff_departments", type_="unique")
    op.create_unique_constraint(
        op.f(ONE_DEPARTMENT), "staff_departments", ["tenant_id", "staff_member_id"]
    )


def upgrade() -> None:
    one_department()
    op.execute(DROP_UNUSABLE_RULES)
    op.execute(SWITCH_OFF_PLACE_RULES)
    op.drop_constraint(op.f("ck_assignment_rules_kind"), "assignment_rules", type_="check")
    op.create_check_constraint(
        op.f("ck_assignment_rules_kind"), "assignment_rules", "kind IN ('block', 'cover')"
    )
    op.drop_index("ix_assignment_rules_tenant_id_position", table_name="assignment_rules")
    for column in ("position", "county_id", "state"):
        op.drop_column("assignment_rules", column)
    op.drop_table("assignment_level_counties")
    for column in ("all_states", "states"):
        op.drop_column("assignment_levels", column)
    op.drop_column("assignment_settings", "enforce_place")


def place_columns() -> None:
    op.add_column(
        "assignment_settings",
        sa.Column("enforce_place", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.add_column(
        "assignment_levels",
        sa.Column("all_states", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "assignment_levels",
        sa.Column("states", sa.ARRAY(sa.Text()), server_default=sa.text("'{}'"), nullable=False),
    )
    op.execute("UPDATE assignment_levels SET all_states = true")
    op.create_check_constraint(
        op.f("ck_assignment_levels_states_filled"),
        "assignment_levels",
        "array_position(states, NULL) IS NULL",
    )
    op.create_table(
        "assignment_level_counties",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("level_id", sa.Uuid(), nullable=False),
        sa.Column("county_id", sa.Uuid(), nullable=False),
        sa.Column("state", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("assignment_level_counties", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "level_id"],
            ["assignment_levels.tenant_id", "assignment_levels.id"],
            name=op.f("fk_assignment_level_counties_tenant_id_level_id_assignment_levels"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "county_id"],
            ["counties.tenant_id", "counties.id"],
            name=op.f("fk_assignment_level_counties_tenant_id_county_id_counties"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "level_id",
            "county_id",
            name=op.f("uq_assignment_level_counties_tenant_id_level_id_county_id"),
        ),
        sa.CheckConstraint("state ~ '^[A-Z]{2}$'", name=op.f("ck_assignment_level_counties_state")),
    )
    company_table("assignment_level_counties")


def rule_columns() -> None:
    op.add_column("assignment_rules", sa.Column("state", sa.Text(), nullable=True))
    op.add_column("assignment_rules", sa.Column("county_id", sa.Uuid(), nullable=True))
    op.add_column("assignment_rules", sa.Column("position", sa.BigInteger(), nullable=True))
    op.execute(
        "UPDATE assignment_rules r SET position = ranked.place FROM ("
        "SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY created_at, id) AS place"
        " FROM assignment_rules) ranked WHERE ranked.id = r.id"
    )
    op.alter_column("assignment_rules", "position", nullable=False)
    op.create_foreign_key(
        op.f("fk_assignment_rules_tenant_id_county_id_counties"),
        "assignment_rules",
        "counties",
        ["tenant_id", "county_id"],
        ["tenant_id", "id"],
        ondelete="CASCADE",
    )
    op.create_check_constraint(
        op.f("ck_assignment_rules_state"), "assignment_rules", "state ~ '^[A-Z]{2}$'"
    )
    op.create_check_constraint(
        op.f("ck_assignment_rules_position"), "assignment_rules", "position >= 1"
    )
    op.create_index(
        "ix_assignment_rules_tenant_id_position", "assignment_rules", ["tenant_id", "position"]
    )
    op.drop_constraint(op.f("ck_assignment_rules_kind"), "assignment_rules", type_="check")
    op.create_check_constraint(
        op.f("ck_assignment_rules_kind"),
        "assignment_rules",
        "kind IN ('block', 'prefer', 'cover')",
    )


def downgrade() -> None:
    place_columns()
    rule_columns()
    op.drop_constraint(op.f(ONE_DEPARTMENT), "staff_departments", type_="unique")
    op.create_unique_constraint(
        op.f(EACH_DEPARTMENT),
        "staff_departments",
        ["tenant_id", "staff_member_id", "department_id"],
    )
