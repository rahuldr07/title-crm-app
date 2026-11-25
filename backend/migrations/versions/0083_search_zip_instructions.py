import sqlalchemy as sa
from alembic import op

from migrations.helpers import create_definer

revision = "0083"
down_revision = "0082"
branch_labels = None
depends_on = None

UNQUOTED = "regexp_replace(lower({}), '[''\u2019]', '', 'g')"
SPACED = "' ' || regexp_replace(" + UNQUOTED + ", '[^[:alnum:]]+', ' ', 'g')"
STRIPPED = "regexp_replace(lower({}), '[^[:alnum:]]+', '', 'g')"
INDEXES = tuple(
    (f"ix_orders_{column}_words", SPACED.format(column))
    for column in ("property_zip", "instructions")
)
HEADER = (
    "LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp\nAS $$\n"
    "WITH t AS (SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid AS id),\n"
    "p AS (SELECT {pattern} AS pattern)\n"
)
ESCAPED = r"replace(replace(replace({}, '\', '\\'), '%', '\%'), '_', '\_')"
STARTS = "'% ' || " + ESCAPED.format("word") + " || '%'"
HOLDS = "'%' || " + ESCAPED.format("found") + " || '%'"


def _arm(source: str, column: str, how: str) -> str:
    alias = source.split()[1]
    target = "id" if alias == "o" else "order_id"
    field = f"{alias}.{column}"
    held, guard = {
        "starts": (f"({SPACED.format(field)}) LIKE p.pattern", "NOT fuzzy"),
        "near": (f"word OPERATOR(extensions.<%) ({SPACED.format(field)})", "fuzzy"),
        "always": (f"({SPACED.format(field)}) LIKE p.pattern", "true"),
        "bare": (f"{STRIPPED.format(field)} LIKE p.pattern", "true"),
    }[how]
    query = (
        sa.select(sa.literal_column(f"{alias}.{target}"))
        .select_from(sa.text(f"{source}, t, p"))
        .where(sa.text(f"{alias}.tenant_id = t.id AND {guard} AND {held}"))
    )
    return str(query.compile(compile_kwargs={"literal_binds": True}))


def _function(signature: str, pattern: str, arms: list[str]) -> str:
    return (
        f"CREATE FUNCTION {signature} RETURNS SETOF uuid\n"
        + HEADER.format(pattern=pattern)
        + "\nUNION ".join(arms)
        + "\n$$"
    )


ORDER_IDS = "search_order_ids(word text, fuzzy boolean)"
ORDER_IDENTS = "search_order_idents(found text)"
LENDER_IDS = "search_draft_lender_ids(word text, fuzzy boolean)"
FUNCTIONS = (
    (
        "search_order_ids(text, boolean)",
        _function(
            ORDER_IDS,
            STARTS,
            [
                _arm("orders o", "property_street", "starts"),
                _arm("orders o", "property_street", "near"),
                _arm("orders o", "property_city", "starts"),
                _arm("orders o", "property_city", "near"),
                _arm("orders o", "property_zip", "always"),
                _arm("orders o", "instructions", "always"),
                _arm("order_parties x", "full_name", "starts"),
                _arm("order_parties x", "full_name", "near"),
            ],
        ),
    ),
    (
        "search_order_idents(text)",
        _function(
            ORDER_IDENTS,
            HOLDS,
            [
                _arm("orders o", "number", "bare"),
                _arm("orders o", "parcel_number", "bare"),
                _arm("orders o", "client_file_number", "bare"),
            ],
        ),
    ),
    (
        "search_draft_lender_ids(text, boolean)",
        _function(
            LENDER_IDS,
            STARTS,
            [
                _arm("intake_drafts d", "lender", "starts") + " AND d.order_id IS NOT NULL",
                _arm("intake_drafts d", "lender", "near") + " AND d.order_id IS NOT NULL",
            ],
        ),
    ),
)


def upgrade() -> None:
    for name, expression in INDEXES:
        op.execute(
            f"CREATE INDEX {name} ON orders USING gin (({expression}) extensions.gin_trgm_ops)"
        )
    for signature, body in FUNCTIONS:
        create_definer(signature, body, anonymous_only=False)


def downgrade() -> None:
    for signature, _ in reversed(FUNCTIONS):
        op.execute(f"DROP FUNCTION {signature}")
    for name, _ in reversed(INDEXES):
        op.execute(f"DROP INDEX {name}")
