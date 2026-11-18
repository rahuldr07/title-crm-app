from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.invoices.rules import PaymentMethod


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


class Invoice(CompanyRecord):
    __tablename__ = "invoices"
    __table_args__ = company_table_args(
        Index("ix_invoices_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        UniqueConstraint("tenant_id", "number"),
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        to_account("created_by_id"),
        to_account("issued_by_id"),
        to_account("sent_by_id"),
        Index("ix_invoices_tenant_id_client_id_issued_on", "tenant_id", "client_id", "issued_on"),
        Index(
            "uq_invoices_open_draft",
            "tenant_id",
            "client_id",
            "period_month",
            unique=True,
            postgresql_where=text(
                "issued_on IS NULL AND voided_at IS NULL AND period_month IS NOT NULL"
            ),
        ),
        CheckConstraint(r"period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="period_month"),
        CheckConstraint(
            "(issued_on IS NULL) = (number IS NULL) AND (issued_on IS NULL) = (due_on IS NULL)",
            name="issued_has_number_and_due",
        ),
        CheckConstraint("voided_at IS NULL OR issued_on IS NULL", name="void_only_drafts"),
        CheckConstraint("subtotal >= 0 AND total >= 0", name="amounts"),
        CheckConstraint(
            "(sent_at IS NULL) = (sent_to IS NULL) AND (sent_at IS NULL OR issued_on IS NOT NULL)",
            name="sent_when_issued",
        ),
    )

    number: Mapped[str | None]
    client_id: Mapped[UUID]
    period_month: Mapped[str | None]
    issued_on: Mapped[date | None]
    due_on: Mapped[date | None]
    subtotal: Mapped[Decimal]
    total: Mapped[Decimal]
    client_snapshot: Mapped[dict[str, Any]]
    voided_at: Mapped[datetime | None]
    void_note: Mapped[str | None]
    created_by_id: Mapped[UUID | None]
    issued_by_id: Mapped[UUID | None]
    sent_at: Mapped[datetime | None]
    sent_to: Mapped[str | None]
    sent_by_id: Mapped[UUID | None]


class InvoiceLine(CompanyRecord):
    __tablename__ = "invoice_lines"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "invoice_id"], ["invoices.tenant_id", "invoices.id"]),
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        UniqueConstraint("tenant_id", "order_id"),
        ForeignKeyConstraint(["tenant_id", "cost_id"], ["order_costs.tenant_id", "order_costs.id"]),
        Index("ix_invoice_lines_tenant_id_invoice_id", "tenant_id", "invoice_id"),
        Index("uq_invoice_lines_tenant_id_cost_id", "tenant_id", "cost_id", unique=True),
        CheckConstraint("quantity >= 1", name="quantity"),
        CheckConstraint("unit_amount >= 0 AND amount >= 0", name="amounts"),
    )

    invoice_id: Mapped[UUID]
    order_id: Mapped[UUID | None]
    cost_id: Mapped[UUID | None]
    description: Mapped[str]
    quantity: Mapped[int] = mapped_column(server_default=text("1"))
    unit_amount: Mapped[Decimal]
    amount: Mapped[Decimal]
    product_code: Mapped[str | None]
    product_name: Mapped[str | None]


class Payment(CompanyRecord):
    __tablename__ = "payments"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "invoice_id"], ["invoices.tenant_id", "invoices.id"]),
        to_account("created_by_id"),
        Index("ix_payments_tenant_id_invoice_id", "tenant_id", "invoice_id"),
        one_of("method", PaymentMethod),
        CheckConstraint("amount > 0", name="amount"),
        access="append",
    )

    invoice_id: Mapped[UUID]
    received_on: Mapped[date]
    amount: Mapped[Decimal]
    method: Mapped[PaymentMethod] = mapped_column(Choice(PaymentMethod))
    reference: Mapped[str | None]
    created_by_id: Mapped[UUID | None]


class CreditNote(CompanyRecord):
    __tablename__ = "credit_notes"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "number"),
        ForeignKeyConstraint(["tenant_id", "invoice_id"], ["invoices.tenant_id", "invoices.id"]),
        to_account("created_by_id"),
        Index("ix_credit_notes_tenant_id_invoice_id", "tenant_id", "invoice_id"),
        CheckConstraint("amount > 0", name="amount"),
        access="append",
    )

    number: Mapped[str]
    invoice_id: Mapped[UUID]
    issued_on: Mapped[date]
    amount: Mapped[Decimal]
    reason_note: Mapped[str]
    created_by_id: Mapped[UUID | None]
