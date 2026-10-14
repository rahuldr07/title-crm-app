import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import audit, company_keys, enable_tenant_rls, grant_app, stamps

revision = "0034"
down_revision = "0031"
branch_labels = None
depends_on = None
AUDIT_LOG = sa.table(
    "audit_log",
    sa.column("table_name", sa.Text()),
    sa.column("old_values", postgresql.JSONB()),
    sa.column("new_values", postgresql.JSONB()),
)
MONEY: dict[str, tuple[str, ...]] = {
    "invoices": ("subtotal", "total"),
    "invoice_lines": ("unit_amount", "amount"),
    "payments": ("amount",),
    "credit_notes": ("amount",),
    "leads": ("expected_value",),
    "orders": ("fee", "fee_breakdown"),
}
GUARD_BODY = """
CREATE OR REPLACE FUNCTION guard_issued_invoice() RETURNS trigger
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
      {frozen}
    ) THEN
      RAISE EXCEPTION 'an issued invoice is frozen' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  {lines}
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$
"""
MORE_FROZEN = """OR NEW.void_note IS DISTINCT FROM OLD.void_note
      OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id
      OR NEW.issued_by_id IS DISTINCT FROM OLD.issued_by_id"""
LINES_BEFORE = """IF EXISTS (
    SELECT FROM invoices i
    WHERE i.tenant_id = OLD.tenant_id AND i.id = OLD.invoice_id AND i.issued_on IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'the lines of an issued invoice are frozen' USING ERRCODE = '23514';
  END IF;"""
LINES_AFTER = """IF TG_OP <> 'INSERT' AND EXISTS (
    SELECT FROM invoices i
    WHERE i.tenant_id = OLD.tenant_id AND i.id = OLD.invoice_id AND i.issued_on IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'the lines of an issued invoice are frozen' USING ERRCODE = '23514';
  END IF;
  IF TG_OP <> 'DELETE' AND EXISTS (
    SELECT FROM invoices i
    WHERE i.tenant_id = NEW.tenant_id AND i.id = NEW.invoice_id AND i.issued_on IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'the lines of an issued invoice are frozen' USING ERRCODE = '23514';
  END IF;"""


REOPEN_GUARD = """
CREATE FUNCTION guard_invoiced_order() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT FROM invoice_lines l
    JOIN invoices i ON i.tenant_id = l.tenant_id AND i.id = l.invoice_id
    WHERE l.tenant_id = OLD.tenant_id AND l.order_id = OLD.id AND i.issued_on IS NOT NULL
      AND i.total > coalesce(
        (SELECT sum(c.amount) FROM credit_notes c
          WHERE c.tenant_id = i.tenant_id AND c.invoice_id = i.id), 0)
  ) THEN
    RAISE EXCEPTION 'an order on an issued invoice cannot be reopened until it is credited'
      USING ERRCODE = '23514', CONSTRAINT = 'orders_not_reopened_while_invoiced';
  END IF;
  RETURN NEW;
END
$$
"""


def reaudit(exclusions: dict[str, tuple[str, ...]]) -> None:
    for table, columns in exclusions.items():
        op.execute(f"DROP TRIGGER audit ON {table}")
        audit(table, exclude=columns)


def upgrade() -> None:
    op.create_table(
        "staff_ctc_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("annual_ctc", sa.Numeric(14, 2), nullable=False),
        sa.Column("effective_on", sa.Date(), nullable=False),
        sa.Column("set_by_id", sa.Uuid(), nullable=True),
        sa.Column("set_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("staff_ctc_history", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
            name=op.f("fk_staff_ctc_history_tenant_id_staff_member_id_staff_members"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "set_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_staff_ctc_history_tenant_id_set_by_id_accounts"),
        ),
        sa.CheckConstraint("annual_ctc >= 0", name=op.f("ck_staff_ctc_history_annual_ctc")),
    )
    op.create_index(
        "ix_staff_ctc_history_tenant_id_staff_member_id_set_at",
        "staff_ctc_history",
        ["tenant_id", "staff_member_id", "set_at"],
    )
    enable_tenant_rls("staff_ctc_history")
    grant_app("staff_ctc_history", "append")
    op.execute(
        "INSERT INTO staff_ctc_history"
        " (id, tenant_id, staff_member_id, annual_ctc, effective_on, set_at)"
        " SELECT gen_random_uuid(), tenant_id, staff_member_id, annual_ctc, ctc_effective_on, now()"
        " FROM staff_pay_details WHERE annual_ctc > 0"
    )
    reaudit(MONEY)
    for table, columns in MONEY.items():
        names = sa.cast(
            postgresql.array(list(columns), type_=sa.Text()), postgresql.ARRAY(sa.Text())
        )
        op.execute(
            sa.update(AUDIT_LOG)
            .where(AUDIT_LOG.c.table_name == table)
            .values(
                old_values=AUDIT_LOG.c.old_values.op("-")(names),
                new_values=AUDIT_LOG.c.new_values.op("-")(names),
            )
        )
    op.execute(GUARD_BODY.replace("{frozen}", MORE_FROZEN).replace("{lines}", LINES_AFTER))
    op.execute("DROP TRIGGER guard_issued ON invoice_lines")
    op.execute(
        "CREATE TRIGGER guard_issued BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines"
        " FOR EACH ROW EXECUTE FUNCTION guard_issued_invoice()"
    )
    op.execute(REOPEN_GUARD)
    op.execute(
        "CREATE TRIGGER guard_invoiced BEFORE UPDATE ON orders FOR EACH ROW"
        " WHEN (OLD.delivered_at IS NOT NULL AND NEW.delivered_at IS NULL)"
        " EXECUTE FUNCTION guard_invoiced_order()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER guard_invoiced ON orders")
    op.execute("DROP FUNCTION guard_invoiced_order()")
    op.execute("DROP TRIGGER guard_issued ON invoice_lines")
    op.execute(GUARD_BODY.replace("{frozen}", "").replace("{lines}", LINES_BEFORE))
    op.execute(
        "CREATE TRIGGER guard_issued BEFORE UPDATE OR DELETE ON invoice_lines"
        " FOR EACH ROW EXECUTE FUNCTION guard_issued_invoice()"
    )
    reaudit(dict.fromkeys(MONEY, ()))
    op.drop_table("staff_ctc_history")
