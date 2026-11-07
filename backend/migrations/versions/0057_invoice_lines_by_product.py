from importlib import import_module

import sqlalchemy as sa
from alembic import op

revision = "0057"
down_revision = "0056"
branch_labels = None
depends_on = None
SENT_ONCE = """
      OR (OLD.sent_at IS NOT NULL AND (
        NEW.sent_at IS DISTINCT FROM OLD.sent_at
        OR NEW.sent_to IS DISTINCT FROM OLD.sent_to
        OR NEW.sent_by_id IS DISTINCT FROM OLD.sent_by_id
      ))"""


def guard(sent_once: bool) -> str:
    invoices = import_module("migrations.versions.0034_review_fixes")
    offboarding = import_module("migrations.versions.0040_company_export_and_offboarding")
    frozen = invoices.MORE_FROZEN + (SENT_ONCE if sent_once else "")
    body = invoices.GUARD_BODY.replace("{frozen}", frozen).replace("{lines}", invoices.LINES_AFTER)
    return body.replace("BEGIN\n", offboarding.BYPASS, 1)


def upgrade() -> None:
    op.add_column("invoice_lines", sa.Column("product_code", sa.Text(), nullable=True))
    op.add_column("invoice_lines", sa.Column("product_name", sa.Text(), nullable=True))
    op.execute(guard(sent_once=True))


def downgrade() -> None:
    op.execute(guard(sent_once=False))
    op.drop_column("invoice_lines", "product_name")
    op.drop_column("invoice_lines", "product_code")
