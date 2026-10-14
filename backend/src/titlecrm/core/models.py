from datetime import datetime, time
from enum import StrEnum
from typing import Any

from sqlalchemy import CheckConstraint, Index, Time, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, Record, company_table_args, one_of, table_args


class Counter(StrEnum):
    ORDER = "order"
    INVOICE = "invoice"
    CREDIT_NOTE = "credit_note"


class TenantCounter(CompanyRecord):
    __tablename__ = "tenant_counters"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "kind"), one_of("kind", Counter), audited=False
    )

    kind: Mapped[Counter] = mapped_column(Choice(Counter))
    value: Mapped[int]


class Schedule(CompanyRecord):
    __tablename__ = "schedules"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "job"), CheckConstraint("days BETWEEN 1 AND 127", name="days")
    )

    job: Mapped[str]
    local_time: Mapped[time] = mapped_column(Time())
    days: Mapped[int]
    time_zone: Mapped[str]
    next_run_at: Mapped[datetime]


class InboundEvent(CompanyRecord):
    __tablename__ = "inbound_events"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "provider", "event_id"),
        Index(
            "ix_inbound_events_unhandled",
            "tenant_id",
            "created_at",
            postgresql_where=text("handled_at IS NULL"),
        ),
        audited=False,
    )

    provider: Mapped[str]
    event_id: Mapped[str]
    payload: Mapped[dict[str, Any]]
    handled_at: Mapped[datetime | None]


class KeyPurpose(StrEnum):
    AEAD = "aead"
    MAC = "mac"


class CompanyKeyset(CompanyRecord):
    __tablename__ = "company_keysets"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "purpose"), one_of("purpose", KeyPurpose), access="append"
    )

    purpose: Mapped[KeyPurpose] = mapped_column(Choice(KeyPurpose))
    keyset: Mapped[str]


class JobFailure(Record):
    __tablename__ = "job_failures"
    __table_args__ = table_args(
        Index("ix_job_failures_job_id", "job_id"), access="append", audited=False
    )

    job_id: Mapped[int]
    task_name: Mapped[str]
    attempt: Mapped[int]
    gave_up: Mapped[bool]
    error: Mapped[str]
