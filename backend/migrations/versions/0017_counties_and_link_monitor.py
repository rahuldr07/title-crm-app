import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0017"
down_revision = "0015"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    ("counties.view", "See the counties, their links and the link check results", ADMIN),
    ("counties.manage", "Change counties and their links, and run the link check", ADMIN),
)
HEALTH = "'unchecked', 'ok', 'broken', 'moved', 'login_required', 'slow'"


def upgrade() -> None:
    op.create_table(
        "counties",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("state", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("fips", sa.Text(), nullable=True),
        sa.Column("index_start_year", sa.BigInteger(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("counties", account=False),
        sa.UniqueConstraint(
            "tenant_id", "state", "name", name=op.f("uq_counties_tenant_id_state_name")
        ),
    )
    company_table("counties")
    op.create_table(
        "county_links",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("county_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=True),
        sa.Column("last_status", sa.Text(), server_default=sa.text("'unchecked'"), nullable=False),
        sa.Column("status_since_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_ms", sa.BigInteger(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("county_links", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "county_id"],
            ["counties.tenant_id", "counties.id"],
            name=op.f("fk_county_links_tenant_id_county_id_counties"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "county_id",
            "kind",
            name=op.f("uq_county_links_tenant_id_county_id_kind"),
        ),
        sa.CheckConstraint(f"last_status IN ({HEALTH})", name=op.f("ck_county_links_last_status")),
    )
    op.create_index(
        op.f("ix_county_links_tenant_id_last_status"),
        "county_links",
        ["tenant_id", "last_status"],
    )
    company_table("county_links")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("county_links")
    op.drop_table("counties")
