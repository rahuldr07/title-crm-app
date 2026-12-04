from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel

from titlecrm.core.schemas import IsoDay, Money
from titlecrm.modules.reports.rules import ExportFormat, ExportStatus, Grouping, ReportKind


class Severity(StrEnum):
    BAD = "bad"
    WARN = "warn"


class AlertKind(StrEnum):
    BROKEN_LINKS = "broken_links"
    LINK_CHECK_DUE = "link_check_due"
    PAST_DUE = "past_due"
    FOLLOW_UP = "follow_up"
    THIN_DEPARTMENTS = "thin_departments"


class Throughput(BaseModel):
    received_today: int
    received_week: int
    delivered_today: int
    delivered_week: int


class OnTime(BaseModel):
    delivered: int
    late: int
    rate_bps: int | None
    target_bps: int
    meets_target: bool | None


class StatusCount(BaseModel):
    status: str
    count: int


class DepartmentLoad(BaseModel):
    department_id: UUID
    code: str
    name: str
    open_orders: int
    late_orders: int
    people: int


class ClientVolume(BaseModel):
    client_id: UUID
    code: str
    name: str
    orders: int
    revenue: Money | None


class DashboardBilling(BaseModel):
    unbilled_orders: int
    unbilled_amount: Money
    clients_to_bill: int
    owed: Money
    overdue: Money
    overdue_invoices: int


class DashboardMoney(BaseModel):
    open_value: Money
    delivered_week_value: Money
    billing: DashboardBilling | None


class DashboardWaiting(BaseModel):
    count: int
    oldest_started_at: datetime | None


class DashboardOut(BaseModel):
    throughput: Throughput
    on_time: OnTime
    open_orders: int
    open_by_status: list[StatusCount]
    past_due: int
    due_within_4h: int
    at_risk: int
    unassigned: int | None
    to_give_out: int | None = None
    department_load: list[DepartmentLoad]
    top_clients: list[ClientVolume]
    money: DashboardMoney | None
    waiting: DashboardWaiting | None = None


class AlertOut(BaseModel):
    kind: AlertKind
    severity: Severity
    count: int
    names: list[str]
    target: str
    last_checked_at: datetime | None = None


class BadgesOut(BaseModel):
    past_due: int | None
    follow_ups: int | None
    broken_links: int | None
    unbilled: int | None
    exceptions: int | None
    intake: int | None


class ColumnKind(StrEnum):
    TEXT = "text"
    COUNT = "count"
    HOURS = "hours"
    SCORE = "score"
    BPS = "bps"
    MONEY = "money"


class ReportColumn(BaseModel):
    key: str
    label: str
    kind: ColumnKind


Cell = str | int | None


class ReportOut(BaseModel):
    kind: ReportKind
    group: Grouping
    since: date
    until: date
    generated_at: datetime
    columns: list[ReportColumn]
    rows: list[list[Cell]]
    totals: list[Cell] | None


class ReportFilter(BaseModel):
    group: Grouping | None = None
    since: IsoDay | None = None
    until: IsoDay | None = None
    client_id: UUID | None = None
    product_id: UUID | None = None


class ExportCreate(ReportFilter):
    kind: ReportKind
    format: ExportFormat = ExportFormat.CSV


class ExportOut(BaseModel):
    id: UUID
    kind: ReportKind
    group: Grouping
    since: date
    until: date
    status: ExportStatus
    format: ExportFormat
    note: str | None
    error: str | None
    filename: str | None
    size_bytes: int | None
    requested_at: datetime
    completed_at: datetime | None
    expires_at: datetime


class SetupStepOut(BaseModel):
    key: str
    done: bool
    count: int
    missing: list[str]
