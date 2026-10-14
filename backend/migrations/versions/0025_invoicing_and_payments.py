import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    (
        "invoices.view",
        "See invoices, the invoicing matrix and what is waiting to be invoiced",
        ADMIN,
    ),
    ("invoices.manage", "Draft, issue and void invoices and write credit notes", ADMIN),
    ("payments.record", "Record payments received against invoices", ADMIN),
)
METHODS = "'ach', 'wire', 'check', 'card', 'other'"
GUARD = """
CREATE FUNCTION guard_issued_invoice() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    IF OLD.issued_on IS NOT NULL AND (
      NEW.number IS DISTINCT FROM OLD.number
      OR NEW.client_id IS DISTINCT FROM OLD.client_id
      OR NEW.period_month IS DISTINCT FROM OLD.period_month
      OR NEW.issued_on IS DISTINCT FROM OLD.issued_on
      OR NEW.due_on IS DISTINCT FROM OLD.due_on
      OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
      OR NEW.total IS DISTINCT FROM OLD.total
      OR NEW.client_snapshot IS DISTINCT FROM OLD.client_snapshot
      OR NEW.voided_at IS DISTINCT FROM OLD.voided_at
    ) THEN
      RAISE EXCEPTION 'an issued invoice is frozen' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT FROM invoices i
    WHERE i.tenant_id = OLD.tenant_id AND i.id = OLD.invoice_id AND i.issued_on IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'the lines of an issued invoice are frozen' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$
"""


def upgrade() -> None:
    op.add_column(
        "clients",
        sa.Column(
            "payment_terms_days", sa.BigInteger(), server_default=sa.text("30"), nullable=False
        ),
    )
    op.create_check_constraint(
        op.f("ck_clients_payment_terms_days"), "clients", "payment_terms_days BETWEEN 0 AND 365"
    )
    op.drop_constraint(op.f("ck_tenant_counters_kind"), "tenant_counters", type_="check")
    op.create_check_constraint(
        op.f("ck_tenant_counters_kind"),
        "tenant_counters",
        "kind IN ('order', 'invoice', 'credit_note')",
    )
    op.create_table(
        "invoices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.Text(), nullable=True),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("period_month", sa.Text(), nullable=True),
        sa.Column("issued_on", sa.Date(), nullable=True),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False),
        sa.Column("total", sa.Numeric(14, 2), nullable=False),
        sa.Column("client_snapshot", sa.dialects.postgresql.JSONB(), nullable=False),
        sa.Column("voided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("void_note", sa.Text(), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        sa.Column("issued_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("invoices", account=False),
        sa.UniqueConstraint("tenant_id", "number", name=op.f("uq_invoices_tenant_id_number")),
        sa.ForeignKeyConstraint(
            ["tenant_id", "client_id"],
            ["clients.tenant_id", "clients.id"],
            name=op.f("fk_invoices_tenant_id_client_id_clients"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "created_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_invoices_tenant_id_created_by_id_accounts"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "issued_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_invoices_tenant_id_issued_by_id_accounts"),
        ),
        sa.CheckConstraint(
            r"period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name=op.f("ck_invoices_period_month")
        ),
        sa.CheckConstraint(
            "(issued_on IS NULL) = (number IS NULL) AND (issued_on IS NULL) = (due_on IS NULL)",
            name=op.f("ck_invoices_issued_has_number_and_due"),
        ),
        sa.CheckConstraint(
            "voided_at IS NULL OR issued_on IS NULL", name=op.f("ck_invoices_void_only_drafts")
        ),
        sa.CheckConstraint("subtotal >= 0 AND total >= 0", name=op.f("ck_invoices_amounts")),
    )
    op.create_index(
        "ix_invoices_tenant_id_client_id_issued_on",
        "invoices",
        ["tenant_id", "client_id", "issued_on"],
    )
    op.create_index(
        "uq_invoices_open_draft",
        "invoices",
        ["tenant_id", "client_id", "period_month"],
        unique=True,
        postgresql_where=sa.text(
            "issued_on IS NULL AND voided_at IS NULL AND period_month IS NOT NULL"
        ),
    )
    company_table("invoices")
    op.create_table(
        "invoice_lines",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("invoice_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("quantity", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("unit_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        *stamps(),
        *company_keys("invoice_lines", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "invoice_id"],
            ["invoices.tenant_id", "invoices.id"],
            name=op.f("fk_invoice_lines_tenant_id_invoice_id_invoices"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "order_id"],
            ["orders.tenant_id", "orders.id"],
            name=op.f("fk_invoice_lines_tenant_id_order_id_orders"),
        ),
        sa.UniqueConstraint(
            "tenant_id", "order_id", name=op.f("uq_invoice_lines_tenant_id_order_id")
        ),
        sa.CheckConstraint("quantity >= 1", name=op.f("ck_invoice_lines_quantity")),
        sa.CheckConstraint(
            "unit_amount >= 0 AND amount >= 0", name=op.f("ck_invoice_lines_amounts")
        ),
    )
    op.create_index(
        "ix_invoice_lines_tenant_id_invoice_id", "invoice_lines", ["tenant_id", "invoice_id"]
    )
    company_table("invoice_lines")
    op.create_table(
        "payments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("invoice_id", sa.Uuid(), nullable=False),
        sa.Column("received_on", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("method", sa.Text(), nullable=False),
        sa.Column("reference", sa.Text(), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("payments", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "invoice_id"],
            ["invoices.tenant_id", "invoices.id"],
            name=op.f("fk_payments_tenant_id_invoice_id_invoices"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "created_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_payments_tenant_id_created_by_id_accounts"),
        ),
        sa.CheckConstraint(f"method IN ({METHODS})", name=op.f("ck_payments_method")),
        sa.CheckConstraint("amount > 0", name=op.f("ck_payments_amount")),
    )
    op.create_index("ix_payments_tenant_id_invoice_id", "payments", ["tenant_id", "invoice_id"])
    company_table("payments", "append")
    op.create_table(
        "credit_notes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.Text(), nullable=False),
        sa.Column("invoice_id", sa.Uuid(), nullable=False),
        sa.Column("issued_on", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("reason_note", sa.Text(), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("credit_notes", account=False),
        sa.UniqueConstraint("tenant_id", "number", name=op.f("uq_credit_notes_tenant_id_number")),
        sa.ForeignKeyConstraint(
            ["tenant_id", "invoice_id"],
            ["invoices.tenant_id", "invoices.id"],
            name=op.f("fk_credit_notes_tenant_id_invoice_id_invoices"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "created_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_credit_notes_tenant_id_created_by_id_accounts"),
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_credit_notes_amount")),
    )
    op.create_index(
        "ix_credit_notes_tenant_id_invoice_id", "credit_notes", ["tenant_id", "invoice_id"]
    )
    company_table("credit_notes", "append")
    op.execute(GUARD)
    op.execute(
        "CREATE TRIGGER guard_issued BEFORE UPDATE ON invoices"
        " FOR EACH ROW EXECUTE FUNCTION guard_issued_invoice()"
    )
    op.execute(
        "CREATE TRIGGER guard_issued BEFORE UPDATE OR DELETE ON invoice_lines"
        " FOR EACH ROW EXECUTE FUNCTION guard_issued_invoice()"
    )
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("credit_notes")
    op.drop_table("payments")
    op.drop_table("invoice_lines")
    op.drop_table("invoices")
    op.execute("DROP FUNCTION guard_issued_invoice()")
    op.execute("DELETE FROM tenant_counters WHERE kind = 'credit_note'")
    op.drop_constraint(op.f("ck_tenant_counters_kind"), "tenant_counters", type_="check")
    op.create_check_constraint(
        op.f("ck_tenant_counters_kind"), "tenant_counters", "kind IN ('order', 'invoice')"
    )
    op.drop_constraint(op.f("ck_clients_payment_terms_days"), "clients", type_="check")
    op.drop_column("clients", "payment_terms_days")
