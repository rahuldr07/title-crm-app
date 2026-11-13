from datetime import date

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    CAPABILITIES,
    audit,
    company_keys,
    create_definer,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0059"
down_revision = "0058"
branch_labels = None
depends_on = None

ADDED = date(2026, 11, 12)
VIEW, MANAGE = "intake.view", "intake.manage"
CAPABILITY_ROWS = (
    (VIEW, "See the order intake inbox, its drafts and attachments"),
    (MANAGE, "Correct, dismiss and confirm intake drafts, and rotate the intake address"),
)
LEVELS = {VIEW: "view", MANAGE: "manage"}
FOLLOWS = {VIEW: "orders.view", MANAGE: "orders.create"}
TEMPLATES = {"admin": (VIEW, MANAGE), "ops": (VIEW, MANAGE), "sales": (VIEW,), "accounts": (VIEW,)}
MESSAGE_STATUSES = "'new', 'drafted', 'duplicate', 'dismissed', 'failed'"
DRAFT_STATUSES = "'ready', 'needs_review', 'created', 'dismissed'"
LOOKUP_SIGNATURE = "intake_tenant_by_address(text)"
LOOKUP = """
CREATE FUNCTION intake_tenant_by_address(p_local text)
RETURNS TABLE (tenant_id uuid, address_id uuid)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY
    SELECT a.tenant_id, a.id
      FROM public.intake_addresses a
      JOIN public.tenants t ON t.id = a.tenant_id
     WHERE a.local_part = p_local AND a.active AND t.status = 'active'
     ORDER BY a.created_at, a.id
     LIMIT 1;
END
$$
"""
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
    "role_templates", sa.column("key", sa.Text()), sa.column("grants", postgresql.JSONB())
)
ROLE_GRANTS = sa.table(
    "role_grants",
    sa.column("id", sa.Uuid()),
    sa.column("tenant_id", sa.Uuid()),
    sa.column("role_id", sa.Uuid()),
    sa.column("permission", sa.Text()),
    sa.column("scope", sa.Text()),
)


def key(table: str, column: str, target: str, ondelete: str | None = None) -> sa.Constraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        [f"{target}.tenant_id", f"{target}.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_{target}"),
        ondelete=ondelete,
    )


def clearing(table: str, column: str, target: str) -> sa.Constraint:
    return key(table, column, target, f"SET NULL ({column})")


def empty_list() -> sa.TextClause:
    return sa.text("'[]'::jsonb")


def addresses() -> None:
    op.create_table(
        "intake_addresses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("local_part", sa.Text(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("intake_addresses", account=False),
        sa.UniqueConstraint(
            "tenant_id", "local_part", name=op.f("uq_intake_addresses_tenant_id_local_part")
        ),
        sa.CheckConstraint(
            "local_part ~ '^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$'",
            name=op.f("ck_intake_addresses_local_part"),
        ),
        sa.CheckConstraint(
            "active = (rotated_at IS NULL)", name=op.f("ck_intake_addresses_rotated")
        ),
    )
    op.create_index(
        "uq_intake_addresses_active",
        "intake_addresses",
        ["tenant_id"],
        unique=True,
        postgresql_where=sa.text("active"),
    )
    op.create_index("ix_intake_addresses_local_part", "intake_addresses", ["local_part"])
    enable_tenant_rls("intake_addresses")
    grant_app("intake_addresses", "crud")
    audit("intake_addresses")


def messages() -> None:
    table = "intake_messages"
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("address_id", sa.Uuid(), nullable=False),
        sa.Column("inbound_event_id", sa.Uuid(), nullable=True),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("provider_event_id", sa.Text(), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("from_address", sa.Text(), nullable=False),
        sa.Column("from_name", sa.Text(), nullable=True),
        sa.Column("to_address", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("text_body", sa.Text(), nullable=False),
        sa.Column("rfc_message_id", sa.Text(), nullable=True),
        sa.Column("content_hash", sa.Text(), nullable=False),
        sa.Column("raw_key", sa.Text(), nullable=True),
        sa.Column("raw_size", sa.BigInteger(), nullable=False),
        sa.Column(
            "attachments_dropped", sa.BigInteger(), server_default=sa.text("0"), nullable=False
        ),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("failure_reason", sa.Text(), nullable=True),
        sa.Column("duplicate_of_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys(table, account=False),
        key(table, "address_id", "intake_addresses"),
        clearing(table, "inbound_event_id", "inbound_events"),
        clearing(table, "duplicate_of_id", "intake_messages"),
        sa.CheckConstraint(f"status IN ({MESSAGE_STATUSES})", name=op.f(f"ck_{table}_status")),
        sa.CheckConstraint(
            "(status = 'failed') = (failure_reason IS NOT NULL)", name=op.f(f"ck_{table}_failure")
        ),
        sa.CheckConstraint(
            "raw_size >= 0 AND attachments_dropped >= 0", name=op.f(f"ck_{table}_sizes")
        ),
    )
    op.create_index(
        "uq_intake_messages_rfc_message_id",
        table,
        ["tenant_id", "rfc_message_id"],
        unique=True,
        postgresql_where=sa.text("status <> 'duplicate'"),
    )
    op.create_index(
        "ix_intake_messages_tenant_id_content_hash", table, ["tenant_id", "content_hash"]
    )
    op.create_index(
        "ix_intake_messages_tenant_id_inbound_event_id", table, ["tenant_id", "inbound_event_id"]
    )
    op.create_index(
        "ix_intake_messages_tenant_id_received_at_id", table, ["tenant_id", "received_at", "id"]
    )
    enable_tenant_rls(table)
    grant_app(table, "crud")


def attachments() -> None:
    table = "intake_attachments"
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.BigInteger(), nullable=False),
        sa.Column("filename", sa.Text(), nullable=False),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("sha256", sa.Text(), nullable=False),
        *stamps(),
        *company_keys(table, account=False),
        key(table, "message_id", "intake_messages", "CASCADE"),
        sa.UniqueConstraint(
            "tenant_id",
            "message_id",
            "position",
            name=op.f(f"uq_{table}_tenant_id_message_id_position"),
        ),
        sa.CheckConstraint("size >= 0 AND position >= 0", name=op.f(f"ck_{table}_sizes")),
    )
    enable_tenant_rls(table)
    grant_app(table, "crud")


def drafts() -> None:
    table = "intake_drafts"
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=True),
        sa.Column("client_file_number", sa.Text(), nullable=True),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("tier", sa.Text(), server_default=sa.text("'standard'"), nullable=False),
        sa.Column("property_street", sa.Text(), nullable=True),
        sa.Column("property_city", sa.Text(), nullable=True),
        sa.Column("property_state", sa.Text(), nullable=True),
        sa.Column("property_zip", sa.Text(), nullable=True),
        sa.Column("county_id", sa.Uuid(), nullable=True),
        sa.Column("buyers", postgresql.JSONB(), server_default=empty_list(), nullable=False),
        sa.Column("sellers", postgresql.JSONB(), server_default=empty_list(), nullable=False),
        sa.Column(
            "evidence", postgresql.JSONB(), server_default=sa.text("'{}'::jsonb"), nullable=False
        ),
        sa.Column("corrected", postgresql.JSONB(), server_default=empty_list(), nullable=False),
        sa.Column("duplicate_of_order_id", sa.Uuid(), nullable=True),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dismiss_reason", sa.Text(), nullable=True),
        *stamps(),
        *company_keys(table, account=False),
        key(table, "message_id", "intake_messages", "CASCADE"),
        sa.UniqueConstraint(
            "tenant_id", "message_id", name=op.f(f"uq_{table}_tenant_id_message_id")
        ),
        key(table, "client_id", "clients"),
        key(table, "product_id", "products"),
        clearing(table, "county_id", "counties"),
        clearing(table, "duplicate_of_order_id", "orders"),
        clearing(table, "order_id", "orders"),
        key(table, "decided_by_id", "accounts"),
        sa.CheckConstraint(f"status IN ({DRAFT_STATUSES})", name=op.f(f"ck_{table}_status")),
        sa.CheckConstraint(
            "tier IN ('standard', 'priority', 'rush')", name=op.f(f"ck_{table}_tier")
        ),
        sa.CheckConstraint(
            "status <> 'created' OR decided_at IS NOT NULL", name=op.f(f"ck_{table}_created")
        ),
        sa.CheckConstraint(
            "(status = 'dismissed') = (dismiss_reason IS NOT NULL)",
            name=op.f(f"ck_{table}_dismissed"),
        ),
    )
    op.create_index(
        "ix_intake_drafts_tenant_id_status_created_at", table, ["tenant_id", "status", "created_at"]
    )
    op.create_index(
        "ix_intake_drafts_tenant_id_created_at_id", table, ["tenant_id", "created_at", "id"]
    )
    op.create_index("ix_intake_drafts_tenant_id_order_id", table, ["tenant_id", "order_id"])
    enable_tenant_rls(table)
    grant_app(table, "crud")
    audit(table)


def permissions() -> None:
    op.execute(
        sa.insert(CAPABILITIES).values(
            [
                {
                    "key": name,
                    "description": text,
                    "default_roles": sa.cast(
                        postgresql.array(["admin"], type_=sa.Text()), postgresql.ARRAY(sa.Text())
                    ),
                }
                for name, text in CAPABILITY_ROWS
            ]
        )
    )
    op.execute(
        postgresql.insert(CATALOGUE)
        .values(
            [
                {
                    "key": name,
                    "area": "orders",
                    "level": level,
                    "sensitive": False,
                    "needs_passkey": False,
                    "added_in": ADDED,
                }
                for name, level in LEVELS.items()
            ]
        )
        .on_conflict_do_nothing()
    )
    op.execute(
        postgresql.insert(SCOPES)
        .values([{"permission": name, "scope": "company"} for name in LEVELS])
        .on_conflict_do_nothing()
    )
    for template, names in TEMPLATES.items():
        added = sa.func.jsonb_build_object(*(part for name in names for part in (name, "company")))
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == template)
            .values(grants=TEMPLATE_ROWS.c.grants.op("||")(added))
        )
    for name, held in FOLLOWS.items():
        op.execute(
            postgresql.insert(ROLE_GRANTS)
            .from_select(
                ["id", "tenant_id", "role_id", "permission", "scope"],
                sa.select(
                    sa.func.gen_random_uuid(),
                    ROLE_GRANTS.c.tenant_id,
                    ROLE_GRANTS.c.role_id,
                    sa.literal(name),
                    sa.literal("company"),
                ).where(ROLE_GRANTS.c.permission == held, ROLE_GRANTS.c.scope == "company"),
            )
            .on_conflict_do_nothing()
        )


def upgrade() -> None:
    addresses()
    messages()
    attachments()
    drafts()
    create_definer(LOOKUP_SIGNATURE, LOOKUP)
    permissions()


def downgrade() -> None:
    names = list(LEVELS)
    op.execute(sa.delete(ROLE_GRANTS).where(ROLE_GRANTS.c.permission.in_(names)))
    for template in TEMPLATES:
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == template)
            .values(grants=TEMPLATE_ROWS.c.grants.op("-")(VIEW).op("-")(MANAGE))
        )
    op.execute(sa.delete(SCOPES).where(SCOPES.c.permission.in_(names)))
    op.execute(sa.delete(CATALOGUE).where(CATALOGUE.c.key.in_(names)))
    remove_capabilities(*names)
    op.execute(f"DROP FUNCTION {LOOKUP_SIGNATURE}")
    for table in ("intake_drafts", "intake_attachments", "intake_messages", "intake_addresses"):
        op.drop_table(table)
