from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.privacy.rules import Kind, RequestKind, RequestStatus


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


class RetentionSetting(CompanyRecord):
    __tablename__ = "retention_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "kind"),
        one_of("kind", Kind),
        CheckConstraint("keep_days BETWEEN 1 AND 3650", name="keep_days"),
        CheckConstraint(
            "kind NOT IN ('security_events', 'audit_log') OR keep_days >= 397", name="log_floor"
        ),
    )

    kind: Mapped[Kind] = mapped_column(Choice(Kind))
    keep_days: Mapped[int]


class RetentionRun(CompanyRecord):
    __tablename__ = "retention_runs"
    __table_args__ = company_table_args(
        Index("ix_retention_runs_tenant_id_started_at", "tenant_id", "started_at"),
        access="append",
        audited=False,
    )

    started_at: Mapped[datetime]
    finished_at: Mapped[datetime]
    counts: Mapped[dict[str, Any]]
    batches: Mapped[int]
    truncated: Mapped[bool]


class DataRequest(CompanyRecord):
    __tablename__ = "data_requests"
    __table_args__ = company_table_args(
        Index("ix_data_requests_tenant_id_filed_at_id", "tenant_id", "filed_at", "id"),
        ForeignKeyConstraint(
            ["tenant_id", "subject_staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
        ),
        to_account("subject_account_id"),
        to_account("requested_by_id"),
        to_account("decided_by_id"),
        one_of("kind", RequestKind),
        one_of("status", RequestStatus),
        CheckConstraint(
            "subject_account_id IS NOT NULL OR subject_staff_member_id IS NOT NULL", name="subject"
        ),
        CheckConstraint("(kind = 'correction') = (changes IS NOT NULL)", name="changes"),
        CheckConstraint(
            "(status IN ('completed', 'refused')) = (decided_at IS NOT NULL)", name="decided_at"
        ),
        Index("ix_data_requests_tenant_id_status_filed_at", "tenant_id", "status", "filed_at"),
        Index("ix_data_requests_tenant_id_requested_by_id", "tenant_id", "requested_by_id"),
        Index(
            "uq_data_requests_open_subject",
            "tenant_id",
            "kind",
            "subject_account_id",
            "subject_staff_member_id",
            unique=True,
            postgresql_where=text("status = 'open'"),
            postgresql_nulls_not_distinct=True,
        ),
    )

    kind: Mapped[RequestKind] = mapped_column(Choice(RequestKind))
    status: Mapped[RequestStatus] = mapped_column(Choice(RequestStatus))
    subject_account_id: Mapped[UUID | None]
    subject_staff_member_id: Mapped[UUID | None]
    requested_by_id: Mapped[UUID]
    filed_at: Mapped[datetime]
    note: Mapped[str | None]
    changes: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    decided_by_id: Mapped[UUID | None]
    decided_at: Mapped[datetime | None]
    decision_note: Mapped[str | None]
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))


class Attachment(CompanyRecord):
    __tablename__ = "data_request_attachments"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "request_id"],
            ["data_requests.tenant_id", "data_requests.id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("tenant_id", "request_id", "section"),
        audited=False,
    )

    request_id: Mapped[UUID]
    section: Mapped[str]
    body: Mapped[dict[str, Any]]
