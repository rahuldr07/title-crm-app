import sqlalchemy as sa
from alembic import op

revision = "0064"
down_revision = "0063"
branch_labels = None
depends_on = None

TABLES = ("order_ratings", "order_rating_revisions")
CRITERIA = ("accuracy", "completeness", "format")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("score", sa.BigInteger(), nullable=True))
        rows = sa.table(table, *(sa.column(name) for name in CRITERIA), sa.column("score"))
        op.execute(rows.update().values(score=sa.func.least(*(rows.c[n] for n in CRITERIA))))
        for name, expression in (
            ("score", "score BETWEEN 1 AND 5"),
            ("score_not_null", "score IS NOT NULL"),
        ):
            op.execute(
                f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_{name} CHECK ({expression})"
                " NOT VALID"
            )
            op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT ck_{table}_{name}")
        op.alter_column(table, "score", nullable=False)
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT ck_{table}_score_not_null")


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT ck_{table}_score")
        op.drop_column(table, "score")
