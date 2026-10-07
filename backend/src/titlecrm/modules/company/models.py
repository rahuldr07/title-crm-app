from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of


class DateFormat(StrEnum):
    DAY_MONTH_NAME = "dd MMM yyyy"
    DAY_MONTH = "dd/MM/yyyy"
    MONTH_DAY = "MM/dd/yyyy"
    ISO = "yyyy-MM-dd"


class Calendar(StrEnum):
    STAFF = "staff"
    CLIENT = "client"


class StatusKind(StrEnum):
    MAIN = "main"
    EXCEPTION = "exception"
    TERMINAL = "terminal"


class CompanySettings(CompanyRecord):
    __tablename__ = "company_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"), one_of("date_format", DateFormat)
    )

    home_state: Mapped[str | None]
    staff_tz: Mapped[str] = mapped_column(server_default=text("'Asia/Kolkata'"))
    client_tz: Mapped[str] = mapped_column(server_default=text("'America/New_York'"))
    date_format: Mapped[DateFormat] = mapped_column(
        Choice(DateFormat), server_default=text("'dd MMM yyyy'")
    )


class Holiday(CompanyRecord):
    __tablename__ = "holidays"
    __table_args__ = company_table_args(
        Index(
            "uq_holidays_live",
            "tenant_id",
            "calendar",
            "day",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
        one_of("calendar", Calendar),
    )

    day: Mapped[date]
    name: Mapped[str]
    calendar: Mapped[Calendar] = mapped_column(Choice(Calendar))
    removed_at: Mapped[datetime | None]


class OrderStatus(CompanyRecord):
    __tablename__ = "order_statuses"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "code"), one_of("kind", StatusKind)
    )

    code: Mapped[str]
    name: Mapped[str]
    kind: Mapped[StatusKind] = mapped_column(Choice(StatusKind))
    position: Mapped[int]
    pauses_clock: Mapped[bool] = mapped_column(server_default=text("false"))
    needs_reason: Mapped[bool] = mapped_column(server_default=text("false"))
    is_locked: Mapped[bool] = mapped_column(server_default=text("false"))
