from alembic import op

from titlecrm.core.orm import APP_ROLE

revision = "0081"
down_revision = "0080"
branch_labels = None
depends_on = None

UNQUOTED = "regexp_replace(lower({}), '[''\u2019]', '', 'g')"
SPACED = "' ' || regexp_replace(" + UNQUOTED + ", '[^[:alnum:]]+', ' ', 'g')"
STRIPPED = "regexp_replace(lower({}), '[^[:alnum:]]+', '', 'g')"
WORDS = (
    ("order_parties", "full_name"),
    ("orders", "property_street"),
    ("orders", "property_city"),
    ("clients", "name"),
    ("counties", "name"),
    ("staff_members", "full_name"),
    ("leads", "company_name"),
    ("lead_contacts", "full_name"),
    ("intake_drafts", "lender"),
)
BARE = (("orders", "number"), ("orders", "parcel_number"), ("orders", "client_file_number"))
INDEXES = tuple(
    (f"ix_{table}_{column}_{kind}", table, form.format(column))
    for kind, form, columns in (("words", SPACED, WORDS), ("bare", STRIPPED, BARE))
    for table, column in columns
)


def upgrade() -> None:
    op.execute("CREATE SCHEMA IF NOT EXISTS extensions")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions")
    op.execute(f"GRANT USAGE ON SCHEMA extensions TO {APP_ROLE}")
    for name, table, expression in INDEXES:
        op.execute(
            f"CREATE INDEX {name} ON {table} USING gin (({expression}) extensions.gin_trgm_ops)"
        )


def downgrade() -> None:
    for name, _, _ in reversed(INDEXES):
        op.execute(f"DROP INDEX {name}")
    op.execute("DROP EXTENSION pg_trgm")
    op.execute("DROP SCHEMA extensions")
