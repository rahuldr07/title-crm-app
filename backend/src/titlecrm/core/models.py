from enum import StrEnum

from sqlalchemy import UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of


class Counter(StrEnum):
    ORDER = "order"
    INVOICE = "invoice"


class TenantCounter(CompanyRecord):
    __tablename__ = "tenant_counters"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "kind"), one_of("kind", Counter), audited=False
    )

    kind: Mapped[Counter] = mapped_column(Choice(Counter))
    value: Mapped[int]
