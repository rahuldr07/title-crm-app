from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import ARRAY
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


class WaitingOn(StrEnum):
    CLIENT = "client"
    COUNTY = "county"
    LEAD = "lead"


class WaitWho(StrEnum):
    HOLDER = "holder"
    DEPARTMENT = "department"


class StageAccessKind(StrEnum):
    WORKS = "works"
    SEES = "sees"


class WorkflowStage(StrEnum):
    SEARCH = "search"
    SEARCH_QC = "search_qc"
    TYPING = "typing"
    TYPING_QC = "typing_qc"
    RTS = "rts"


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
    intake_automatic_paused: Mapped[bool] = mapped_column(server_default=text("false"))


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
        UniqueConstraint("tenant_id", "code"),
        one_of("kind", StatusKind),
        one_of("waiting_on", WaitingOn),
    )

    code: Mapped[str]
    name: Mapped[str]
    kind: Mapped[StatusKind] = mapped_column(Choice(StatusKind))
    position: Mapped[int]
    pauses_clock: Mapped[bool] = mapped_column(server_default=text("false"))
    needs_reason: Mapped[bool] = mapped_column(server_default=text("false"))
    is_locked: Mapped[bool] = mapped_column(server_default=text("false"))
    waiting_on: Mapped[WaitingOn | None] = mapped_column(Choice(WaitingOn))
    retired_at: Mapped[datetime | None]


class WaitingRule(CompanyRecord):
    __tablename__ = "waiting_rules"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "status_id"], ["order_statuses.tenant_id", "order_statuses.id"]
        ),
        UniqueConstraint("tenant_id", "status_id", "stage"),
        one_of("stage", WorkflowStage),
        one_of("who", WaitWho),
    )

    status_id: Mapped[UUID]
    stage: Mapped[WorkflowStage] = mapped_column(Choice(WorkflowStage))
    who: Mapped[WaitWho] = mapped_column(Choice(WaitWho))


class StageAccess(CompanyRecord):
    __tablename__ = "stage_access"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "department_id"], ["departments.tenant_id", "departments.id"]
        ),
        UniqueConstraint("tenant_id", "stage", "department_id"),
        one_of("stage", WorkflowStage),
        one_of("access", StageAccessKind),
    )

    stage: Mapped[WorkflowStage] = mapped_column(Choice(WorkflowStage))
    department_id: Mapped[UUID]
    access: Mapped[StageAccessKind] = mapped_column(Choice(StageAccessKind))


class WorkflowSettings(CompanyRecord):
    __tablename__ = "workflow_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("cardinality(scale_words) = 5", name="scale_words"),
    )

    version: Mapped[int] = mapped_column(server_default=text("1"))
    scale_words: Mapped[list[str]] = mapped_column(ARRAY(Text()))
