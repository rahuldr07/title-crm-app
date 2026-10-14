from datetime import datetime, time
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import BigInteger

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.sla.rules import ClockMode

SHARE_COLUMNS = ("search_bps", "search_qc_bps", "typing_bps", "typing_qc_bps", "rts_bps")
TOTAL = " + ".join(SHARE_COLUMNS)


def share_checks() -> list[CheckConstraint]:
    return [CheckConstraint(f"{name} BETWEEN 0 AND 10000", name=name) for name in SHARE_COLUMNS] + [
        CheckConstraint(f"{TOTAL} = 10000", name="shares_total")
    ]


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


class SlaSettings(CompanyRecord):
    __tablename__ = "sla_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        one_of("clock_mode", ClockMode),
        CheckConstraint("business_start < business_end", name="business_hours"),
        CheckConstraint(
            "cardinality(business_weekdays) BETWEEN 1 AND 7"
            " AND business_weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::bigint[]",
            name="business_weekdays",
        ),
        CheckConstraint("buffer_bps BETWEEN 0 AND 5000", name="buffer_bps"),
        CheckConstraint("at_risk_bps BETWEEN 1 AND 10000", name="at_risk_bps"),
        CheckConstraint("on_time_target_bps BETWEEN 1 AND 10000", name="on_time_target_bps"),
        *share_checks(),
    )

    clock_mode: Mapped[ClockMode] = mapped_column(
        Choice(ClockMode), server_default=text("'always'")
    )
    business_start: Mapped[time] = mapped_column(server_default=text("'09:00'"))
    business_end: Mapped[time] = mapped_column(server_default=text("'18:00'"))
    business_weekdays: Mapped[list[int]] = mapped_column(
        ARRAY(BigInteger()), server_default=text("'{1,2,3,4,5}'")
    )
    buffer_bps: Mapped[int] = mapped_column(server_default=text("1000"))
    at_risk_bps: Mapped[int] = mapped_column(server_default=text("8000"))
    on_time_target_bps: Mapped[int] = mapped_column(server_default=text("9800"))
    search_bps: Mapped[int] = mapped_column(server_default=text("5000"))
    search_qc_bps: Mapped[int] = mapped_column(server_default=text("1100"))
    typing_bps: Mapped[int] = mapped_column(server_default=text("2500"))
    typing_qc_bps: Mapped[int] = mapped_column(server_default=text("1000"))
    rts_bps: Mapped[int] = mapped_column(server_default=text("400"))


class ProductBudgetSplit(CompanyRecord):
    __tablename__ = "product_budget_splits"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "product_id"], ["products.tenant_id", "products.id"]),
        Index(
            "uq_product_budget_splits_scope",
            "tenant_id",
            "product_id",
            "tier",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
        CheckConstraint("tier IN ('standard', 'priority', 'rush')", name="tier"),
        CheckConstraint("product_id IS NOT NULL OR tier IS NOT NULL", name="scope"),
        *share_checks(),
    )

    product_id: Mapped[UUID | None]
    tier: Mapped[str | None]
    search_bps: Mapped[int]
    search_qc_bps: Mapped[int]
    typing_bps: Mapped[int]
    typing_qc_bps: Mapped[int]
    rts_bps: Mapped[int]
