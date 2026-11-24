from alembic import op

revision = "0083"
down_revision = "0082"
branch_labels = None
depends_on = None

UNQUOTED = "regexp_replace(lower({}), '[''\u2019]', '', 'g')"
SPACED = "' ' || regexp_replace(" + UNQUOTED + ", '[^[:alnum:]]+', ' ', 'g')"
INDEXES = tuple(
    (f"ix_orders_{column}_words", SPACED.format(column))
    for column in ("property_zip", "instructions")
)


def upgrade() -> None:
    for name, expression in INDEXES:
        op.execute(
            f"CREATE INDEX {name} ON orders USING gin (({expression}) extensions.gin_trgm_ops)"
        )


def downgrade() -> None:
    for name, _ in reversed(INDEXES):
        op.execute(f"DROP INDEX {name}")
