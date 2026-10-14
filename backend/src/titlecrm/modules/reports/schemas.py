from datetime import datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel

from titlecrm.core.schemas import Money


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
    people: int


class ClientVolume(BaseModel):
    client_id: UUID
    code: str
    name: str
    orders: int
    revenue: Money | None


class DashboardMoney(BaseModel):
    open_value: Money
    delivered_week_value: Money


class DashboardOut(BaseModel):
    throughput: Throughput
    on_time: OnTime
    open_orders: int
    open_by_status: list[StatusCount]
    past_due: int
    due_within_4h: int
    at_risk: int
    department_load: list[DepartmentLoad]
    top_clients: list[ClientVolume]
    money: DashboardMoney | None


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
