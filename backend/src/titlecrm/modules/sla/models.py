from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import CompanyRecord, company_table_args


class PromiseRule(CompanyRecord):
    __tablename__ = "promise_rules"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        ForeignKeyConstraint(["tenant_id", "product_id"], ["products.tenant_id", "products.id"]),
        Index(
            "uq_promise_rules_scope",
            "tenant_id",
            "client_id",
            "product_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
            postgresql_nulls_not_distinct=True,
        ),
        CheckConstraint("promise_hours BETWEEN 1 AND 720", name="promise_hours"),
    )

    client_id: Mapped[UUID | None]
    product_id: Mapped[UUID | None]
    promise_hours: Mapped[int]
    removed_at: Mapped[datetime | None] = mapped_column(default=None)
