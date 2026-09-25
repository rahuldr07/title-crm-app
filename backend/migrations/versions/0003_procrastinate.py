from pathlib import Path

from alembic import op

from titlecrm.core.orm import APP_ROLE

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

SCHEMA = Path(__file__).parents[1] / "sql" / "procrastinate_3_9_0.sql"
PIN_FUNCTIONS = """
DO $$
DECLARE
  function regprocedure;
BEGIN
  FOR function IN
    SELECT p.oid::regprocedure FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'procrastinate'
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %s SET search_path = pg_catalog, procrastinate, pg_temp', function
    );
  END LOOP;
END
$$
"""


def upgrade() -> None:
    op.execute("CREATE SCHEMA procrastinate")
    op.execute("SET LOCAL search_path TO procrastinate")
    op.execute(SCHEMA.read_text())
    op.execute("SET LOCAL search_path TO public")
    op.execute(PIN_FUNCTIONS)
    op.execute(f"GRANT USAGE ON SCHEMA procrastinate TO {APP_ROLE}")
    op.execute(
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA procrastinate TO {APP_ROLE}"
    )
    op.execute(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA procrastinate TO {APP_ROLE}")


def downgrade() -> None:
    op.execute("DROP SCHEMA procrastinate CASCADE")
