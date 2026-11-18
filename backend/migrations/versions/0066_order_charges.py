from datetime import date

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0066"
down_revision = "0065"
branch_labels = None
depends_on = None

TABLE = "order_costs"
CHARGES = "orders.charges"
FOLLOWS = "orders.work"
ADDED = date(2026, 11, 18)
SCOPES_OFFERED = ("own", "department", "company")
TEMPLATES = {
    "admin": "company",
    "ops": "company",
    "lead": "department",
    "processor": "own",
    "qc": "own",
}
KINDS = (
    "'county_copy', 'certified_copy', 'recording', 'court', 'tax_certificate', 'abstractor',"
    " 'courier', 'other'"
)
PAID_HOW = "'company_card', 'petty_cash', 'own_money'"
RECORDER = f"fk_{TABLE}_tenant_id_recorded_by_id_accounts"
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


def add_check(name: str, expression: str) -> None:
    op.execute(
        f"ALTER TABLE {TABLE} ADD CONSTRAINT ck_{TABLE}_{name} CHECK ({expression}) NOT VALID"
    )


def columns() -> None:
    op.add_column(
        TABLE, sa.Column("kind", sa.Text(), server_default=sa.text("'other'"), nullable=False)
    )
    op.add_column(TABLE, sa.Column("payee", sa.Text(), nullable=True))
    op.add_column(TABLE, sa.Column("paid_how", sa.Text(), nullable=True))
    op.add_column(
        TABLE,
        sa.Column("has_receipt", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(TABLE, sa.Column("recorded_by_id", sa.Uuid(), nullable=True))
    add_check("kind", f"kind IN ({KINDS})")
    add_check("paid_how", f"paid_how IN ({PAID_HOW})")
    op.execute(
        f"ALTER TABLE {TABLE} ADD CONSTRAINT {RECORDER} FOREIGN KEY (tenant_id, recorded_by_id)"
        " REFERENCES accounts (tenant_id, id) NOT VALID"
    )


def permission() -> None:
    op.execute(
        postgresql.insert(CATALOGUE)
        .values(
            key=CHARGES,
            area="orders",
            level="work",
            sensitive=False,
            needs_passkey=False,
            added_in=ADDED,
        )
        .on_conflict_do_nothing()
    )
    op.execute(
        postgresql.insert(SCOPES)
        .values([{"permission": CHARGES, "scope": scope} for scope in SCOPES_OFFERED])
        .on_conflict_do_nothing()
    )
    for template, scope in TEMPLATES.items():
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == template)
            .values(
                grants=TEMPLATE_ROWS.c.grants.op("||")(sa.func.jsonb_build_object(CHARGES, scope))
            )
        )
    op.execute(
        postgresql.insert(ROLE_GRANTS)
        .from_select(
            ["id", "tenant_id", "role_id", "permission", "scope"],
            sa.select(
                sa.func.gen_random_uuid(),
                ROLE_GRANTS.c.tenant_id,
                ROLE_GRANTS.c.role_id,
                sa.literal(CHARGES),
                ROLE_GRANTS.c.scope,
            ).where(ROLE_GRANTS.c.permission == FOLLOWS),
        )
        .on_conflict_do_nothing()
    )


def upgrade() -> None:
    columns()
    permission()
    with op.get_context().autocommit_block():
        pass
    for name in (f"ck_{TABLE}_kind", f"ck_{TABLE}_paid_how", RECORDER):
        op.execute(f"ALTER TABLE {TABLE} VALIDATE CONSTRAINT {name}")


def downgrade() -> None:
    op.execute(sa.delete(ROLE_GRANTS).where(ROLE_GRANTS.c.permission == CHARGES))
    for template in TEMPLATES:
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == template)
            .values(grants=TEMPLATE_ROWS.c.grants.op("-")(CHARGES))
        )
    op.execute(sa.delete(SCOPES).where(SCOPES.c.permission == CHARGES))
    op.execute(sa.delete(CATALOGUE).where(CATALOGUE.c.key == CHARGES))
    for column in ("recorded_by_id", "has_receipt", "paid_how", "payee", "kind"):
        op.drop_column(TABLE, column)
