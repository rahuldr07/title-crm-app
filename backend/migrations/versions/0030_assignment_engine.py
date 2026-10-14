import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    CAPABILITIES as CAPABILITY_TABLE,
)
from migrations.helpers import (
    GRANTS,
    ROLES,
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
LEAD = ("admin", "lead")
EVERYONE = ("admin", "lead", "staff")
CAPABILITIES = (
    ("assign.view", "See the assignment board, exceptions, capacity, rules and levels", LEAD),
    ("assign.manage", "Place and reassign stages, overriding soft blocks with a reason", LEAD),
    ("assign.rules.manage", "Change assignment rules, levels, coverage and engine settings", ADMIN),
    ("assign.own", "See the stages placed on you for a day", EVERYONE),
    ("orders.view.all", "See every order, not only those where you hold a stage", LEAD),
)
ORDERS_VIEW_ROLES = ("admin", "lead", "staff")
OLD_EVENTS = "'created', 'moved', 'cancelled', 'reopened', 'rated'"
NEW_EVENTS = "'created', 'moved', 'cancelled', 'reopened', 'rated', 'placed'"
STAGES = "'search', 'search_qc', 'typing', 'typing_qc', 'rts'"
SOURCES = "'auto', 'manual', 'replaced'"
JOB = "orders.replace_unavailable_staff"
SCHEDULES = sa.table("schedules", sa.column("job", sa.Text()))
GUARD_SIGNATURE = "guard_stage_placement()"
GUARD = """
CREATE FUNCTION guard_stage_placement() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  key bigint;
BEGIN
  IF NEW.assignee_id IS NOT DISTINCT FROM OLD.assignee_id
     AND NEW.planned_on IS NOT DISTINCT FROM OLD.planned_on THEN
    RETURN NEW;
  END IF;
  key := hashtextextended('assignment:' || NEW.tenant_id::text, 0);
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_locks
     WHERE locktype = 'advisory' AND pid = pg_catalog.pg_backend_pid() AND granted
       AND objsubid = 1
       AND ((classid::bigint << 32) | objid::bigint) = key
  ) THEN
    RAISE EXCEPTION 'a stage is placed only under lock_assignment()' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END
$$
"""


def member_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "staff_member_id"],
        ["staff_members.tenant_id", "staff_members.id"],
        name=op.f(f"fk_{table}_tenant_id_staff_member_id_staff_members"),
        ondelete="CASCADE",
    )


def event_kinds(kinds: str) -> None:
    op.execute("ALTER TABLE order_events DROP CONSTRAINT ck_order_events_kind")
    op.execute(
        f"ALTER TABLE order_events ADD CONSTRAINT ck_order_events_kind CHECK (kind IN ({kinds}))"
    )


def stage_placement() -> None:
    op.add_column("order_stages", sa.Column("assignee_id", sa.Uuid(), nullable=True))
    op.add_column("order_stages", sa.Column("planned_on", sa.Date(), nullable=True))
    op.add_column("order_stages", sa.Column("placed_by_id", sa.Uuid(), nullable=True))
    op.add_column("order_stages", sa.Column("placed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("order_stages", sa.Column("placement_source", sa.Text(), nullable=True))
    op.add_column("order_stages", sa.Column("placement_reason", sa.Text(), nullable=True))
    op.add_column("order_stages", sa.Column("override_reason", sa.Text(), nullable=True))
    op.add_column(
        "order_stages",
        sa.Column(
            "overridden",
            sa.ARRAY(sa.Text()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )
    op.add_column(
        "order_stages",
        sa.Column(
            "placement_trace",
            postgresql.JSONB(),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    for column in ("assignee_id", "placed_by_id"):
        op.create_foreign_key(
            op.f(f"fk_order_stages_tenant_id_{column}_accounts"),
            "order_stages",
            "accounts",
            ["tenant_id", column],
            ["tenant_id", "id"],
        )
    op.create_check_constraint(
        op.f("ck_order_stages_placement_source"),
        "order_stages",
        f"placement_source IN ({SOURCES})",
    )
    op.create_check_constraint(
        op.f("ck_order_stages_placed_together"),
        "order_stages",
        "(assignee_id IS NULL) = (planned_on IS NULL)"
        " AND (assignee_id IS NULL) = (placed_at IS NULL)"
        " AND (assignee_id IS NULL) = (placement_source IS NULL)",
    )
    op.create_check_constraint(
        op.f("ck_order_stages_override_needs_placement"),
        "order_stages",
        "assignee_id IS NOT NULL OR (override_reason IS NULL AND cardinality(overridden) = 0)",
    )
    op.create_index(
        "ix_order_stages_tenant_id_assignee_id_planned_on",
        "order_stages",
        ["tenant_id", "assignee_id", "planned_on"],
        postgresql_where=sa.text("assignee_id IS NOT NULL"),
    )
    op.create_index(
        "ix_order_stages_tenant_id_planned_on",
        "order_stages",
        ["tenant_id", "planned_on"],
        postgresql_where=sa.text("assignee_id IS NOT NULL"),
    )
    op.execute(GUARD)
    op.execute(
        "CREATE TRIGGER guard_placement BEFORE UPDATE ON order_stages"
        " FOR EACH ROW EXECUTE FUNCTION guard_stage_placement()"
    )


def settings_tables() -> None:
    op.create_table(
        "assignment_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        *(
            sa.Column(name, sa.Boolean(), server_default=sa.text("true"), nullable=False)
            for name in (
                "enforce_availability",
                "enforce_target",
                "enforce_place",
                "enforce_product",
                "auto_place",
            )
        ),
        sa.Column("on_change", sa.Text(), server_default=sa.text("'new'"), nullable=False),
        *stamps(),
        *company_keys("assignment_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_assignment_settings_tenant_id")),
        sa.CheckConstraint(
            "on_change IN ('new', 'rerun')", name=op.f("ck_assignment_settings_on_change")
        ),
    )
    company_table("assignment_settings")


def rule_tables() -> None:
    op.create_table(
        "assignment_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("position", sa.BigInteger(), nullable=False),
        sa.Column("stage", sa.Text(), nullable=True),
        sa.Column("client_id", sa.Uuid(), nullable=True),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("county_id", sa.Uuid(), nullable=True),
        sa.Column("state", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("assignment_rules", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "client_id"],
            ["clients.tenant_id", "clients.id"],
            name=op.f("fk_assignment_rules_tenant_id_client_id_clients"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "product_id"],
            ["products.tenant_id", "products.id"],
            name=op.f("fk_assignment_rules_tenant_id_product_id_products"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "county_id"],
            ["counties.tenant_id", "counties.id"],
            name=op.f("fk_assignment_rules_tenant_id_county_id_counties"),
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "kind IN ('block', 'prefer', 'cover')", name=op.f("ck_assignment_rules_kind")
        ),
        sa.CheckConstraint(f"stage IN ({STAGES})", name=op.f("ck_assignment_rules_stage")),
        sa.CheckConstraint("state ~ '^[A-Z]{2}$'", name=op.f("ck_assignment_rules_state")),
        sa.CheckConstraint(
            "char_length(name) BETWEEN 1 AND 120", name=op.f("ck_assignment_rules_name")
        ),
        sa.CheckConstraint("position >= 1", name=op.f("ck_assignment_rules_position")),
    )
    op.create_index(
        "uq_assignment_rules_tenant_id_lower_name",
        "assignment_rules",
        ["tenant_id", sa.text("lower(name)")],
        unique=True,
    )
    op.create_index(
        "ix_assignment_rules_tenant_id_position", "assignment_rules", ["tenant_id", "position"]
    )
    company_table("assignment_rules")
    op.create_table(
        "assignment_rule_people",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("rule_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        *stamps(),
        *company_keys("assignment_rule_people", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "rule_id"],
            ["assignment_rules.tenant_id", "assignment_rules.id"],
            name=op.f("fk_assignment_rule_people_tenant_id_rule_id_assignment_rules"),
            ondelete="CASCADE",
        ),
        member_key("assignment_rule_people"),
        sa.UniqueConstraint(
            "tenant_id",
            "rule_id",
            "staff_member_id",
            name=op.f("uq_assignment_rule_people_tenant_id_rule_id_staff_member_id"),
        ),
    )
    op.create_index(
        "ix_assignment_rule_people_staff_member_id", "assignment_rule_people", ["staff_member_id"]
    )
    company_table("assignment_rule_people")


def level_tables() -> None:
    op.create_table(
        "assignment_levels",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("all_states", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("states", sa.ARRAY(sa.Text()), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("all_products", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        *stamps(),
        *company_keys("assignment_levels", account=False),
        sa.CheckConstraint(
            "char_length(name) BETWEEN 1 AND 80", name=op.f("ck_assignment_levels_name")
        ),
        sa.CheckConstraint(
            "array_position(states, NULL) IS NULL", name=op.f("ck_assignment_levels_states_filled")
        ),
    )
    op.create_index(
        "uq_assignment_levels_tenant_id_lower_name",
        "assignment_levels",
        ["tenant_id", sa.text("lower(name)")],
        unique=True,
    )
    company_table("assignment_levels")
    op.create_table(
        "assignment_level_products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("level_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        *stamps(),
        *company_keys("assignment_level_products", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "level_id"],
            ["assignment_levels.tenant_id", "assignment_levels.id"],
            name=op.f("fk_assignment_level_products_tenant_id_level_id_assignment_levels"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "product_id"],
            ["products.tenant_id", "products.id"],
            name=op.f("fk_assignment_level_products_tenant_id_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "level_id",
            "product_id",
            name=op.f("uq_assignment_level_products_tenant_id_level_id_product_id"),
        ),
    )
    company_table("assignment_level_products")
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
    op.create_table(
        "assignment_level_members",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("level_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        *stamps(),
        *company_keys("assignment_level_members", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "level_id"],
            ["assignment_levels.tenant_id", "assignment_levels.id"],
            name=op.f("fk_assignment_level_members_tenant_id_level_id_assignment_levels"),
        ),
        member_key("assignment_level_members"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            name=op.f("uq_assignment_level_members_tenant_id_staff_member_id"),
        ),
    )
    op.create_index(
        "ix_assignment_level_members_level_id", "assignment_level_members", ["level_id"]
    )
    company_table("assignment_level_members")


def widen_orders_view() -> None:
    op.execute(
        sa.update(CAPABILITY_TABLE)
        .where(CAPABILITY_TABLE.c.key == "orders.view")
        .values(
            default_roles=sa.cast(
                postgresql.array(list(ORDERS_VIEW_ROLES), type_=sa.Text()),
                postgresql.ARRAY(sa.Text()),
            )
        )
    )
    chosen = sa.select(
        sa.func.gen_random_uuid(),
        ROLES.c.tenant_id,
        sa.literal("orders.view"),
        sa.literal("allow"),
        ROLES.c.id,
    ).where(ROLES.c.key.in_(["lead", "staff"]))
    op.execute(
        postgresql.insert(GRANTS)
        .from_select(["id", "tenant_id", "capability", "effect", "role_id"], chosen)
        .on_conflict_do_nothing()
    )


def narrow_orders_view() -> None:
    lead_and_staff = sa.select(ROLES.c.id).where(ROLES.c.key.in_(["lead", "staff"]))
    op.execute(
        sa.delete(GRANTS).where(
            GRANTS.c.capability == "orders.view", GRANTS.c.role_id.in_(lead_and_staff)
        )
    )
    op.execute(
        sa.update(CAPABILITY_TABLE)
        .where(CAPABILITY_TABLE.c.key == "orders.view")
        .values(
            default_roles=sa.cast(
                postgresql.array(["admin"], type_=sa.Text()), postgresql.ARRAY(sa.Text())
            )
        )
    )


def upgrade() -> None:
    settings_tables()
    rule_tables()
    level_tables()
    stage_placement()
    event_kinds(NEW_EVENTS)
    op.execute(
        "INSERT INTO schedules (id, tenant_id, job, local_time, days, time_zone, next_run_at)"
        " SELECT gen_random_uuid(), t.id, 'orders.replace_unavailable_staff', '00:30', 127,"
        " coalesce(c.staff_tz, 'Asia/Kolkata'), now()"
        " FROM tenants t LEFT JOIN company_settings c ON c.tenant_id = t.id"
        " ON CONFLICT DO NOTHING"
    )
    add_capabilities(*CAPABILITIES)
    widen_orders_view()


def downgrade() -> None:
    narrow_orders_view()
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.execute(sa.delete(SCHEDULES).where(SCHEDULES.c.job == JOB))
    op.execute("DELETE FROM order_events WHERE kind = 'placed'")
    event_kinds(OLD_EVENTS)
    op.execute("DROP TRIGGER guard_placement ON order_stages")
    op.execute(f"DROP FUNCTION {GUARD_SIGNATURE}")
    op.drop_index("ix_order_stages_tenant_id_planned_on", "order_stages")
    op.drop_index("ix_order_stages_tenant_id_assignee_id_planned_on", "order_stages")
    for constraint in ("override_needs_placement", "placed_together", "placement_source"):
        op.drop_constraint(op.f(f"ck_order_stages_{constraint}"), "order_stages", type_="check")
    for column in ("placed_by_id", "assignee_id"):
        op.drop_constraint(
            op.f(f"fk_order_stages_tenant_id_{column}_accounts"), "order_stages", type_="foreignkey"
        )
    for column in (
        "placement_trace",
        "overridden",
        "override_reason",
        "placement_reason",
        "placement_source",
        "placed_at",
        "placed_by_id",
        "planned_on",
        "assignee_id",
    ):
        op.drop_column("order_stages", column)
    for table in (
        "assignment_level_members",
        "assignment_level_counties",
        "assignment_level_products",
        "assignment_levels",
        "assignment_rule_people",
        "assignment_rules",
        "assignment_settings",
    ):
        op.drop_table(table)
