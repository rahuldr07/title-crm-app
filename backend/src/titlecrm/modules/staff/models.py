from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    LargeBinary,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of, words_index
from titlecrm.modules.staff.rules import EmploymentStatus, Origin


class TaxRegime(StrEnum):
    NEW = "new"
    OLD = "old"


class EventKind(StrEnum):
    CREATED = "created"
    CHANGED = "changed"
    INVITED = "invited"
    ROLE_CHANGED = "role_changed"
    PAY_CHANGED = "pay_changed"
    PAY_REVEALED = "pay_revealed"
    ON_NOTICE = "on_notice"
    LEFT = "left"
    REACTIVATED = "reactivated"
    CLEANUP_MARKED = "cleanup_marked"


def to_member(local: str = "staff_member_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["staff_members.tenant_id", "staff_members.id"], ondelete="CASCADE"
    )


def to_department() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "department_id"], ["departments.tenant_id", "departments.id"]
    )


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


class Department(CompanyRecord):
    __tablename__ = "departments"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "qc_of_department_id"], ["departments.tenant_id", "departments.id"]
        ),
        UniqueConstraint("tenant_id", "code"),
        CheckConstraint("code ~ '^[a-z][a-z0-9_]{1,39}$'", name="code_format"),
        CheckConstraint("pipeline_position BETWEEN 1 AND 99", name="pipeline_position"),
        CheckConstraint("qc_of_department_id <> id", name="not_its_own_qc"),
        Index(
            "uq_departments_tenant_id_lower_name",
            "tenant_id",
            func.lower("name"),
            unique=True,
            postgresql_where=text("retired_at IS NULL"),
        ),
        Index(
            "uq_departments_pipeline_position",
            "tenant_id",
            "pipeline_position",
            unique=True,
            postgresql_where=text("pipeline_position IS NOT NULL"),
        ),
    )

    code: Mapped[str]
    name: Mapped[str]
    short_code: Mapped[str | None]
    pipeline_position: Mapped[int | None]
    qc_of_department_id: Mapped[UUID | None]
    is_auto_assigned: Mapped[bool] = mapped_column(server_default=text("true"))
    is_builtin: Mapped[bool] = mapped_column(server_default=text("false"))
    description: Mapped[str | None]
    retired_at: Mapped[datetime | None]


class StaffMember(CompanyRecord):
    __tablename__ = "staff_members"
    __table_args__ = company_table_args(
        Index("ix_staff_members_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        words_index(__tablename__, "full_name"),
        to_account("account_id"),
        one_of("employment_status", EmploymentStatus),
        one_of("origin", Origin),
        CheckConstraint("(employment_status = 'left') = (left_on IS NOT NULL)", name="left_on"),
        CheckConstraint("daily_target_count BETWEEN 0 AND 200", name="daily_target"),
        CheckConstraint("phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'", name="phone"),
        CheckConstraint(
            "emergency_contact_phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'", name="emergency_phone"
        ),
        Index(
            "uq_staff_members_tenant_id_account_id",
            "tenant_id",
            "account_id",
            unique=True,
            postgresql_where=text("account_id IS NOT NULL"),
        ),
        Index(
            "uq_staff_members_tenant_id_work_email",
            "tenant_id",
            "work_email",
            unique=True,
            postgresql_where=text("work_email IS NOT NULL"),
        ),
        Index(
            "uq_staff_members_tenant_id_employee_code",
            "tenant_id",
            "employee_code",
            unique=True,
            postgresql_where=text("employee_code IS NOT NULL"),
        ),
        Index(
            "uq_staff_members_tenant_id_candidate_id",
            "tenant_id",
            "candidate_id",
            unique=True,
            postgresql_where=text("candidate_id IS NOT NULL"),
        ),
        Index("ix_staff_members_tenant_id_employment_status", "tenant_id", "employment_status"),
    )

    account_id: Mapped[UUID | None]
    full_name: Mapped[str]
    work_email: Mapped[str | None]
    employment_status: Mapped[EmploymentStatus] = mapped_column(
        Choice(EmploymentStatus), server_default=text("'active'")
    )
    employee_code: Mapped[str | None]
    origin: Mapped[Origin] = mapped_column(Choice(Origin))
    candidate_id: Mapped[UUID | None]
    phone_e164: Mapped[str | None]
    personal_email: Mapped[str | None]
    address_note: Mapped[str | None]
    emergency_contact_name: Mapped[str | None]
    emergency_contact_relation: Mapped[str | None]
    emergency_contact_phone_e164: Mapped[str | None]
    born_on: Mapped[date | None]
    joined_on: Mapped[date]
    left_on: Mapped[date | None]
    leaving_reason_note: Mapped[str | None]
    daily_target_count: Mapped[int] = mapped_column(server_default=text("10"))
    cleanup_requested_at: Mapped[datetime | None]
    cleanup_done_at: Mapped[datetime | None]


class StaffDepartment(CompanyRecord):
    __tablename__ = "staff_departments"
    __table_args__ = company_table_args(
        to_member(),
        to_department(),
        UniqueConstraint("tenant_id", "staff_member_id"),
        Index("ix_staff_departments_department_id", "department_id"),
    )

    staff_member_id: Mapped[UUID]
    department_id: Mapped[UUID]


class StaffPay(CompanyRecord):
    __tablename__ = "staff_pay_details"
    __table_args__ = company_table_args(
        to_member(),
        UniqueConstraint("tenant_id", "staff_member_id"),
        CheckConstraint("bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'", name="ifsc"),
        one_of("tax_regime", TaxRegime),
        CheckConstraint("annual_ctc >= 0", name="annual_ctc"),
        Index(
            "uq_staff_pay_details_pan_lookup",
            "tenant_id",
            "pan_lookup",
            unique=True,
            postgresql_where=text("pan_lookup IS NOT NULL"),
        ),
        Index(
            "uq_staff_pay_details_aadhaar_lookup",
            "tenant_id",
            "aadhaar_lookup",
            unique=True,
            postgresql_where=text("aadhaar_lookup IS NOT NULL"),
        ),
        Index(
            "uq_staff_pay_details_uan_lookup",
            "tenant_id",
            "uan_lookup",
            unique=True,
            postgresql_where=text("uan_lookup IS NOT NULL"),
        ),
        Index(
            "uq_staff_pay_details_esic_number_lookup",
            "tenant_id",
            "esic_number_lookup",
            unique=True,
            postgresql_where=text("esic_number_lookup IS NOT NULL"),
        ),
        Index("ix_staff_pay_details_bank_account_lookup", "tenant_id", "bank_account_lookup"),
    )

    staff_member_id: Mapped[UUID]
    pan_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary())
    pan_lookup: Mapped[bytes | None] = mapped_column(LargeBinary())
    aadhaar_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary())
    aadhaar_lookup: Mapped[bytes | None] = mapped_column(LargeBinary())
    uan_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary())
    uan_lookup: Mapped[bytes | None] = mapped_column(LargeBinary())
    esic_number_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary())
    esic_number_lookup: Mapped[bytes | None] = mapped_column(LargeBinary())
    bank_account_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary())
    bank_account_lookup: Mapped[bytes | None] = mapped_column(LargeBinary())
    bank_ifsc: Mapped[str | None]
    bank_account_name: Mapped[str | None]
    tax_regime: Mapped[TaxRegime] = mapped_column(Choice(TaxRegime), server_default=text("'new'"))
    annual_ctc: Mapped[Decimal] = mapped_column(server_default=text("0"))
    ctc_effective_on: Mapped[date]


class StaffCtcHistory(CompanyRecord):
    __tablename__ = "staff_ctc_history"
    __table_args__ = company_table_args(
        to_member(),
        to_account("set_by_id"),
        CheckConstraint("annual_ctc >= 0", name="annual_ctc"),
        Index(
            "ix_staff_ctc_history_tenant_id_staff_member_id_set_at",
            "tenant_id",
            "staff_member_id",
            "set_at",
        ),
        access="append",
        audited=False,
    )

    staff_member_id: Mapped[UUID]
    annual_ctc: Mapped[Decimal]
    effective_on: Mapped[date]
    set_by_id: Mapped[UUID | None]
    set_at: Mapped[datetime]


class StaffEvent(CompanyRecord):
    __tablename__ = "staff_events"
    __table_args__ = company_table_args(
        to_member(),
        to_account("actor_id"),
        one_of("kind", EventKind),
        Index(
            "ix_staff_events_tenant_id_staff_member_id_occurred_at",
            "tenant_id",
            "staff_member_id",
            "occurred_at",
        ),
        access="append",
        audited=False,
    )

    staff_member_id: Mapped[UUID]
    kind: Mapped[EventKind] = mapped_column(Choice(EventKind))
    actor_id: Mapped[UUID | None]
    data: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    occurred_at: Mapped[datetime]
