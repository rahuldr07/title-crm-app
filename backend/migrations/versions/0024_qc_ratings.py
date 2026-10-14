from typing import Any

import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
EVERYONE = ("admin", "lead", "staff")
CAPABILITIES = (
    ("quality.rate", "Rate the stage a QC stage checks", ADMIN),
    ("quality.own", "See your own QC ratings and quality statistics", EVERYONE),
    ("quality.view", "See every QC rating and the company's quality statistics", ADMIN),
)
OLD_EVENTS = "'created', 'moved', 'cancelled', 'reopened'"
NEW_EVENTS = "'created', 'moved', 'cancelled', 'reopened', 'rated'"


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def score_columns() -> list[sa.Column[Any]]:
    return [
        sa.Column("rater_id", sa.Uuid(), nullable=False),
        sa.Column("accuracy", sa.BigInteger(), nullable=False),
        sa.Column("completeness", sa.BigInteger(), nullable=False),
        sa.Column("format", sa.BigInteger(), nullable=False),
        sa.Column("overall", sa.Numeric(14, 2), nullable=False),
        sa.Column("defect", sa.Boolean(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("rated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def event_kinds(kinds: str) -> None:
    op.execute("ALTER TABLE order_events DROP CONSTRAINT ck_order_events_kind")
    op.execute(
        f"ALTER TABLE order_events ADD CONSTRAINT ck_order_events_kind CHECK (kind IN ({kinds}))"
    )


def upgrade() -> None:
    op.create_table(
        "quality_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("rating_required", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("defect_threshold", sa.BigInteger(), server_default=sa.text("3"), nullable=False),
        *stamps(),
        *company_keys("quality_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_quality_settings_tenant_id")),
        sa.CheckConstraint(
            "defect_threshold BETWEEN 1 AND 4", name=op.f("ck_quality_settings_defect_threshold")
        ),
    )
    company_table("quality_settings")
    op.create_table(
        "order_ratings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("stage", sa.Text(), nullable=False),
        sa.Column("rated_id", sa.Uuid(), nullable=False),
        *score_columns(),
        sa.Column("revision", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        *stamps(),
        *company_keys("order_ratings", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "order_id"],
            ["orders.tenant_id", "orders.id"],
            name=op.f("fk_order_ratings_tenant_id_order_id_orders"),
        ),
        account_key("order_ratings", "rated_id"),
        account_key("order_ratings", "rater_id"),
        sa.UniqueConstraint(
            "tenant_id", "order_id", "stage", name=op.f("uq_order_ratings_tenant_id_order_id_stage")
        ),
        sa.CheckConstraint("stage IN ('search', 'typing')", name=op.f("ck_order_ratings_stage")),
        sa.CheckConstraint(
            "accuracy BETWEEN 1 AND 5 AND completeness BETWEEN 1 AND 5 AND format BETWEEN 1 AND 5",
            name=op.f("ck_order_ratings_scores"),
        ),
        sa.CheckConstraint("overall BETWEEN 1 AND 5", name=op.f("ck_order_ratings_overall")),
        sa.CheckConstraint("rater_id <> rated_id", name=op.f("ck_order_ratings_no_self_rating")),
        sa.CheckConstraint("revision >= 1", name=op.f("ck_order_ratings_revision")),
    )
    op.create_index(
        "ix_order_ratings_tenant_id_rated_id_rated_at",
        "order_ratings",
        ["tenant_id", "rated_id", "rated_at"],
    )
    op.create_index(
        "ix_order_ratings_tenant_id_rated_at", "order_ratings", ["tenant_id", "rated_at"]
    )
    company_table("order_ratings")
    op.create_table(
        "order_rating_revisions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("rating_id", sa.Uuid(), nullable=False),
        sa.Column("revision", sa.BigInteger(), nullable=False),
        *score_columns(),
        *stamps(),
        *company_keys("order_rating_revisions", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "rating_id"],
            ["order_ratings.tenant_id", "order_ratings.id"],
            name=op.f("fk_order_rating_revisions_tenant_id_rating_id_order_ratings"),
        ),
        account_key("order_rating_revisions", "rater_id"),
        sa.UniqueConstraint(
            "tenant_id",
            "rating_id",
            "revision",
            name=op.f("uq_order_rating_revisions_tenant_id_rating_id_revision"),
        ),
    )
    enable_tenant_rls("order_rating_revisions")
    grant_app("order_rating_revisions", "append")
    event_kinds(NEW_EVENTS)
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.execute("DELETE FROM order_events WHERE kind = 'rated'")
    event_kinds(OLD_EVENTS)
    for table in ("order_rating_revisions", "order_ratings", "quality_settings"):
        op.drop_table(table)
