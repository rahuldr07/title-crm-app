from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import CompanyRecord, company_table_args, words_index


class Client(CompanyRecord):
    __tablename__ = "clients"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "code"),
        CheckConstraint("code ~ '^[A-Z0-9]{2,8}$'", name="code_format"),
        CheckConstraint("priority_divisor >= 1", name="priority_divisor"),
        CheckConstraint("rush_divisor >= 1", name="rush_divisor"),
        CheckConstraint("rush_minimum_hours >= 1", name="rush_minimum_hours"),
        CheckConstraint("payment_terms_days BETWEEN 0 AND 365", name="payment_terms_days"),
        CheckConstraint("deal_value >= 0", name="deal_value"),
        words_index(__tablename__, "name"),
    )

    code: Mapped[str]
    name: Mapped[str]
    active: Mapped[bool] = mapped_column(server_default=text("true"))
    payment_terms_days: Mapped[int] = mapped_column(server_default=text("30"))
    invoices_every_order: Mapped[bool] = mapped_column(server_default=text("false"))
    priority_divisor: Mapped[int | None]
    rush_divisor: Mapped[int | None]
    rush_minimum_hours: Mapped[int | None]
    timezone: Mapped[str] = mapped_column(server_default=text("'America/New_York'"))
    billing_email: Mapped[str | None]
    intake_automatic: Mapped[bool] = mapped_column(server_default=text("false"))
    phone: Mapped[str | None]
    deal_value: Mapped[Decimal | None]


class Product(CompanyRecord):
    __tablename__ = "products"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "code"),
        CheckConstraint("code ~ '^[A-Z0-9_]{2,16}$'", name="code_format"),
    )

    code: Mapped[str]
    name: Mapped[str]
    active: Mapped[bool] = mapped_column(server_default=text("true"))


class RateCard(CompanyRecord):
    __tablename__ = "rate_cards"
    __table_args__ = company_table_args(
        Index("ix_rate_cards_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        ForeignKeyConstraint(["tenant_id", "product_id"], ["products.tenant_id", "products.id"]),
        UniqueConstraint(
            "tenant_id",
            "client_id",
            "product_id",
            "effective_from",
            name="uq_rate_cards_scope",
            postgresql_nulls_not_distinct=True,
        ),
        CheckConstraint("amount >= 0", name="amount"),
        CheckConstraint("priority_surcharge >= 0", name="priority_surcharge"),
        CheckConstraint("rush_surcharge >= 0", name="rush_surcharge"),
    )

    client_id: Mapped[UUID | None]
    product_id: Mapped[UUID | None]
    effective_from: Mapped[date]
    amount: Mapped[Decimal]
    priority_surcharge: Mapped[Decimal] = mapped_column(server_default=text("4.00"))
    rush_surcharge: Mapped[Decimal] = mapped_column(server_default=text("9.00"))
