import json

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_keys, company_table, grant_app, stamps
from titlecrm.core.catalogue import LEGACY, PERMISSIONS, TEMPLATES

revision = "0048"
down_revision = "0047"
branch_labels = None
depends_on = None

BUILT_IN = {"lead": "lead", "staff": "processor"}
SECOND = 2
REPORT_REASON = "Roles moved to areas and scopes (decisions 29 and 38)"
RANKS = postgresql.array(["own", "department", "company"], type_=sa.Text())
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
    sa.column("name", sa.Text()),
    sa.column("description", sa.Text()),
    sa.column("grants", postgresql.JSONB()),
)
ROLES = sa.table(
    "roles",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("key", sa.Text()),
    sa.column("is_owner", sa.Boolean()),
    sa.column("template_key", sa.Text()),
    sa.column("template_version", sa.BigInteger()),
    sa.column("reviewed_at", sa.DateTime(timezone=True)),
)
MEMBERS = sa.table(
    "role_members",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("role_id", sa.Uuid()),
    sa.column("account_id", sa.Uuid()),
    sa.column("is_primary", sa.Boolean()),
    sa.column("created_at", sa.DateTime(timezone=True)),
)
GRANTS = sa.table(
    "grants",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("capability", sa.Text()),
    sa.column("effect", sa.Text()),
    sa.column("role_id", sa.Uuid()),
    sa.column("department_id", sa.Uuid()),
    sa.column("account_id", sa.Uuid()),
)
ROLE_GRANTS = sa.table(
    "role_grants",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("role_id", sa.Uuid()),
    sa.column("permission", sa.Text()),
    sa.column("scope", sa.Text()),
)
EVENTS = sa.table(
    "permission_events",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("actor_id", sa.Uuid()),
    sa.column("reason", sa.Text()),
    sa.column("detail", postgresql.JSONB()),
)
KEPT = sa.and_(
    GRANTS.c.account_id.is_not(None),
    GRANTS.c.effect == "allow",
    GRANTS.c.capability == "platform.impersonate",
)
GRANTED = ["id", "tenant_id", "role_id", "permission", "scope"]


def ranked() -> sa.CTE:
    return sa.select(
        MEMBERS.c.id,
        MEMBERS.c.tenant_id,
        MEMBERS.c.account_id,
        MEMBERS.c.role_id,
        sa.func.row_number()
        .over(
            partition_by=(MEMBERS.c.tenant_id, MEMBERS.c.account_id),
            order_by=(MEMBERS.c.created_at, MEMBERS.c.id),
        )
        .label("place"),
    ).cte("ranked")


def empty() -> sa.ColumnElement[object]:
    return sa.cast(sa.literal("[]"), postgresql.JSONB())


def catalogue() -> None:
    op.create_table(
        "permission_catalogue",
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("area", sa.Text(), nullable=False),
        sa.Column("level", sa.Text(), nullable=False),
        sa.Column("sensitive", sa.Boolean(), nullable=False),
        sa.Column("needs_passkey", sa.Boolean(), nullable=False),
        sa.Column("added_in", sa.Date(), nullable=False),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_permission_catalogue")),
    )
    op.create_table(
        "permission_scopes",
        sa.Column("permission", sa.Text(), nullable=False),
        sa.Column("scope", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("permission", "scope", name=op.f("pk_permission_scopes")),
        sa.ForeignKeyConstraint(
            ["permission"],
            ["permission_catalogue.key"],
            name=op.f("fk_permission_scopes_permission_permission_catalogue"),
        ),
        sa.CheckConstraint(
            "scope IN ('own', 'department', 'company')", name=op.f("ck_permission_scopes_scope")
        ),
    )
    op.create_table(
        "role_templates",
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("version", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("grants", postgresql.JSONB(), nullable=False),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_role_templates")),
    )
    for table in ("permission_catalogue", "permission_scopes", "role_templates"):
        grant_app(table, "read")
    op.execute(
        sa.insert(CATALOGUE).values(
            [
                {
                    "key": key,
                    "area": row.area,
                    "level": row.level.value,
                    "sensitive": row.sensitive,
                    "needs_passkey": row.passkey,
                    "added_in": row.added_in,
                }
                for key, row in PERMISSIONS.items()
            ]
        )
    )
    op.execute(
        sa.insert(SCOPES).values(
            [
                {"permission": key, "scope": scope.value}
                for key, row in PERMISSIONS.items()
                for scope in row.scopes
            ]
        )
    )
    op.execute(
        sa.insert(TEMPLATE_ROWS).values(
            [
                {
                    "key": key,
                    "version": row.version,
                    "name": row.name,
                    "description": row.description,
                    "grants": sa.cast(
                        sa.literal(json.dumps({k: v.value for k, v in row.grants.items()})),
                        postgresql.JSONB(),
                    ),
                }
                for key, row in TEMPLATES.items()
            ]
        )
    )


def roles() -> None:
    op.add_column(
        "roles",
        sa.Column("is_owner", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column("roles", sa.Column("template_key", sa.Text(), nullable=True))
    op.add_column("roles", sa.Column("template_version", sa.BigInteger(), nullable=True))
    op.add_column("roles", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(sa.update(ROLES).where(ROLES.c.key == "admin").values(is_owner=True))
    op.create_index(
        "uq_roles_owner", "roles", ["tenant_id"], unique=True, postgresql_where=sa.text("is_owner")
    )


def members() -> None:
    op.add_column(
        "role_members",
        sa.Column("is_primary", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.add_column("role_members", sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("role_members", sa.Column("given_by", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_role_members_tenant_id_given_by_accounts"),
        "role_members",
        "accounts",
        ["tenant_id", "given_by"],
        ["tenant_id", "id"],
    )
    op.create_check_constraint(
        op.f("ck_role_members_primary_undated"),
        "role_members",
        "NOT (is_primary AND ends_at IS NOT NULL)",
    )
    order = ranked()
    op.execute(
        sa.update(MEMBERS)
        .where(MEMBERS.c.id == order.c.id, order.c.place == SECOND)
        .values(is_primary=False)
    )


def role_grants() -> None:
    op.create_table(
        "role_grants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("permission", sa.Text(), nullable=False),
        sa.Column("scope", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("role_grants", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "role_id"],
            ["roles.tenant_id", "roles.id"],
            name=op.f("fk_role_grants_tenant_id_role_id_roles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["permission", "scope"],
            ["permission_scopes.permission", "permission_scopes.scope"],
            name=op.f("fk_role_grants_permission_scope_permission_scopes"),
        ),
        sa.CheckConstraint(
            "scope IN ('own', 'department', 'company')", name=op.f("ck_role_grants_scope")
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "role_id",
            "permission",
            name=op.f("uq_role_grants_tenant_id_role_id_permission"),
        ),
    )
    company_table("role_grants")
    for key, template in BUILT_IN.items():
        each = (
            sa.func.jsonb_each_text(TEMPLATE_ROWS.c.grants)
            .table_valued("key", "value")
            .lateral("each")
        )
        op.execute(
            sa.insert(ROLE_GRANTS).from_select(
                GRANTED,
                sa.select(
                    sa.func.gen_random_uuid(),
                    ROLES.c.tenant_id,
                    ROLES.c.id,
                    each.c.key,
                    each.c.value,
                )
                .join_from(ROLES, TEMPLATE_ROWS, TEMPLATE_ROWS.c.key == template)
                .join(each, sa.true())
                .where(ROLES.c.key == key),
            )
        )
        op.execute(
            sa.update(ROLES)
            .where(ROLES.c.key == key)
            .values(template_key=template, template_version=TEMPLATES[template].version)
        )
    mapped = sa.values(
        sa.column("old", sa.Text()),
        sa.column("permission", sa.Text()),
        sa.column("scope", sa.Text()),
        name="mapped",
    ).data([(old, new, scope.value) for old, targets in LEGACY.items() for new, scope in targets])
    best = sa.func.max(sa.func.array_position(RANKS, mapped.c.scope))
    op.execute(
        sa.insert(ROLE_GRANTS).from_select(
            GRANTED,
            sa.select(
                sa.func.gen_random_uuid(),
                GRANTS.c.tenant_id,
                GRANTS.c.role_id,
                mapped.c.permission,
                RANKS[best],
            )
            .join_from(
                GRANTS,
                ROLES,
                sa.and_(ROLES.c.tenant_id == GRANTS.c.tenant_id, ROLES.c.id == GRANTS.c.role_id),
            )
            .join(mapped, mapped.c.old == GRANTS.c.capability)
            .where(ROLES.c.key.is_(None), GRANTS.c.effect == "allow")
            .group_by(GRANTS.c.tenant_id, GRANTS.c.role_id, mapped.c.permission),
        )
    )
    op.execute(sa.update(ROLES).values(reviewed_at=sa.func.now()))


def report() -> None:
    order = ranked()
    lost = (
        sa.select(
            GRANTS.c.tenant_id,
            sa.func.jsonb_agg(
                postgresql.aggregate_order_by(
                    sa.func.jsonb_build_object(
                        "capability",
                        GRANTS.c.capability,
                        "effect",
                        GRANTS.c.effect,
                        "role_id",
                        GRANTS.c.role_id,
                        "department_id",
                        GRANTS.c.department_id,
                        "account_id",
                        GRANTS.c.account_id,
                    ),
                    GRANTS.c.capability,
                    GRANTS.c.id,
                )
            ).label("rows"),
        )
        .where(~KEPT, sa.or_(GRANTS.c.role_id.is_(None), GRANTS.c.effect == "deny"))
        .group_by(GRANTS.c.tenant_id)
        .cte("lost")
    )
    extra = (
        sa.select(
            order.c.tenant_id,
            sa.func.jsonb_agg(
                postgresql.aggregate_order_by(
                    sa.func.jsonb_build_object(
                        "account_id", order.c.account_id, "role_id", order.c.role_id
                    ),
                    order.c.account_id,
                    order.c.role_id,
                )
            ).label("rows"),
        )
        .where(order.c.place > SECOND)
        .group_by(order.c.tenant_id)
        .cte("extra")
    )
    companies = sa.union(sa.select(lost.c.tenant_id), sa.select(extra.c.tenant_id)).cte("companies")
    op.execute(
        sa.insert(EVENTS).from_select(
            ["id", "tenant_id", "actor_id", "reason", "detail"],
            sa.select(
                sa.func.gen_random_uuid(),
                companies.c.tenant_id,
                sa.null(),
                sa.literal(REPORT_REASON),
                sa.func.jsonb_build_object(
                    "change",
                    sa.func.jsonb_build_object("migration", "0057"),
                    "dropped_grants",
                    sa.func.coalesce(lost.c.rows, empty()),
                    "dropped_memberships",
                    sa.func.coalesce(extra.c.rows, empty()),
                    "gained",
                    empty(),
                    "lost",
                    empty(),
                ),
            )
            .select_from(companies)
            .outerjoin(lost, lost.c.tenant_id == companies.c.tenant_id)
            .outerjoin(extra, extra.c.tenant_id == companies.c.tenant_id),
        )
    )
    op.execute(sa.delete(MEMBERS).where(MEMBERS.c.id == order.c.id, order.c.place > SECOND))
    op.execute(sa.delete(GRANTS).where(~KEPT))


def upgrade() -> None:
    catalogue()
    roles()
    members()
    role_grants()
    report()
    op.create_index(
        "uq_role_members_primary",
        "role_members",
        ["tenant_id", "account_id"],
        unique=True,
        postgresql_where=sa.text("is_primary"),
    )
    op.create_index(
        "uq_role_members_second",
        "role_members",
        ["tenant_id", "account_id"],
        unique=True,
        postgresql_where=sa.text("NOT is_primary"),
    )


def downgrade() -> None:
    capabilities = sa.table("capabilities", sa.column("key"), sa.column("default_roles"))
    op.execute(
        postgresql.insert(GRANTS)
        .from_select(
            ["id", "tenant_id", "capability", "effect", "role_id"],
            sa.select(
                sa.func.gen_random_uuid(),
                ROLES.c.tenant_id,
                capabilities.c.key,
                sa.literal("allow"),
                ROLES.c.id,
            ).join_from(capabilities, ROLES, ROLES.c.key == sa.any_(capabilities.c.default_roles)),
        )
        .on_conflict_do_nothing()
    )
    op.drop_index("uq_role_members_second", "role_members")
    op.drop_index("uq_role_members_primary", "role_members")
    op.drop_table("role_grants")
    op.drop_constraint(op.f("ck_role_members_primary_undated"), "role_members")
    op.drop_constraint(op.f("fk_role_members_tenant_id_given_by_accounts"), "role_members")
    for column in ("given_by", "ends_at", "is_primary"):
        op.drop_column("role_members", column)
    op.drop_index("uq_roles_owner", "roles")
    for column in ("reviewed_at", "template_version", "template_key", "is_owner"):
        op.drop_column("roles", column)
    for table in ("role_templates", "permission_scopes", "permission_catalogue"):
        op.drop_table(table)
