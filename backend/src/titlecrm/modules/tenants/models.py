from enum import StrEnum

from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, Record, one_of, table_args


class TenantStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class Tenant(Record):
    __tablename__ = "tenants"
    __table_args__ = table_args(one_of("status", TenantStatus), access="read")

    slug: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    status: Mapped[TenantStatus] = mapped_column(Choice(TenantStatus), default=TenantStatus.ACTIVE)
