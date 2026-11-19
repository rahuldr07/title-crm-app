from datetime import date, datetime, time
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    Numeric,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.attendance.rules import Direction, Flag, WorkLocation


class Decision(StrEnum):
    APPROVED = "approved"
    REFUSED = "refused"


class CorrectionKind(StrEnum):
    MISSED_IN = "missed_in"
    MISSED_OUT = "missed_out"
    NO_PUNCH = "no_punch"
    LOCATION = "location"


class RosterSource(StrEnum):
    PLANNED = "planned"
    SWAP = "swap"
    CHANGE = "change"


class PunchSource(StrEnum):
    APP = "app"
    CORRECTION = "correction"


class CoverResponse(StrEnum):
    AGREED = "agreed"
    DECLINED = "declined"


def to_member(local: str = "staff_member_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["staff_members.tenant_id", "staff_members.id"]
    )


def to_shift(local: str = "shift_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["attendance_shifts.tenant_id", "attendance_shifts.id"]
    )


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def decided() -> tuple[CheckConstraint, ...]:
    return (
        one_of("decision", Decision),
        CheckConstraint("(decision IS NULL) = (decided_at IS NULL)", name="decided_at"),
    )


class Site(CompanyRecord):
    __tablename__ = "attendance_sites"
    __table_args__ = company_table_args(
        CheckConstraint("latitude BETWEEN -90 AND 90", name="latitude"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="longitude"),
        CheckConstraint("radius_metres BETWEEN 10 AND 10000", name="radius"),
    )

    name: Mapped[str]
    latitude: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    longitude: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    radius_metres: Mapped[int] = mapped_column(server_default=text("250"))
    removed_at: Mapped[datetime | None]


class Shift(CompanyRecord):
    __tablename__ = "attendance_shifts"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "code"),
        CheckConstraint("code ~ '^[a-z][a-z0-9_]{1,39}$'", name="code_format"),
        CheckConstraint("duration_minutes BETWEEN 60 AND 960", name="duration"),
    )

    code: Mapped[str]
    name: Mapped[str]
    starts_time: Mapped[time]
    duration_minutes: Mapped[int]
    colour: Mapped[str | None]
    retired_at: Mapped[datetime | None]


class RosterDay(CompanyRecord):
    __tablename__ = "attendance_roster_days"
    __table_args__ = company_table_args(
        to_member(),
        to_shift(),
        UniqueConstraint("tenant_id", "staff_member_id", "weekday"),
        CheckConstraint("weekday BETWEEN 1 AND 7", name="weekday"),
    )

    staff_member_id: Mapped[UUID]
    weekday: Mapped[int]
    shift_id: Mapped[UUID | None]


class RosterEntry(CompanyRecord):
    __tablename__ = "attendance_roster_entries"
    __table_args__ = company_table_args(
        to_member(),
        to_shift(),
        UniqueConstraint("tenant_id", "staff_member_id", "work_on"),
        Index("ix_attendance_roster_entries_tenant_id_work_on", "tenant_id", "work_on"),
        one_of("source", RosterSource),
    )

    staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    shift_id: Mapped[UUID | None]
    source: Mapped[RosterSource] = mapped_column(Choice(RosterSource))


class Punch(CompanyRecord):
    __tablename__ = "attendance_punches"
    __table_args__ = company_table_args(
        to_member(),
        ForeignKeyConstraint(
            ["tenant_id", "site_id"], ["attendance_sites.tenant_id", "attendance_sites.id"]
        ),
        to_account("created_by_id"),
        Index(
            "ix_attendance_punches_tenant_id_staff_member_id_punched_at",
            "tenant_id",
            "staff_member_id",
            "punched_at",
        ),
        Index("ix_attendance_punches_tenant_id_work_on", "tenant_id", "work_on"),
        one_of("direction", Direction),
        one_of("source", PunchSource),
        one_of("flag_reason", Flag),
        CheckConstraint(
            "location_consent OR (latitude IS NULL AND longitude IS NULL)",
            name="location_needs_consent",
        ),
        CheckConstraint("(latitude IS NULL) = (longitude IS NULL)", name="location_pair"),
        access="append",
    )

    staff_member_id: Mapped[UUID]
    direction: Mapped[Direction] = mapped_column(Choice(Direction))
    punched_at: Mapped[datetime]
    work_on: Mapped[date]
    source: Mapped[PunchSource] = mapped_column(Choice(PunchSource))
    location_consent: Mapped[bool] = mapped_column(server_default=text("false"))
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    accuracy_metres: Mapped[int | None]
    site_id: Mapped[UUID | None]
    flag_reason: Mapped[Flag | None] = mapped_column(Choice(Flag))
    created_by_id: Mapped[UUID | None]


class Correction(CompanyRecord):
    __tablename__ = "attendance_corrections"
    __table_args__ = company_table_args(
        Index("ix_attendance_corrections_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        to_member(),
        to_account("decided_by_id"),
        *decided(),
        one_of("kind", CorrectionKind),
        one_of("location", WorkLocation),
        Index(
            "uq_attendance_corrections_open",
            "tenant_id",
            "staff_member_id",
            "work_on",
            unique=True,
            postgresql_where=text("decision IS NULL"),
        ),
    )

    staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    kind: Mapped[CorrectionKind] = mapped_column(Choice(CorrectionKind))
    claimed_in_at: Mapped[datetime | None]
    claimed_out_at: Mapped[datetime | None]
    location: Mapped[WorkLocation | None] = mapped_column(Choice(WorkLocation))
    reason: Mapped[str]
    decision: Mapped[Decision | None] = mapped_column(Choice(Decision))
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]


class OvertimeClaim(CompanyRecord):
    __tablename__ = "attendance_overtime_claims"
    __table_args__ = company_table_args(
        Index(
            "ix_attendance_overtime_claims_tenant_id_created_at_id", "tenant_id", "created_at", "id"
        ),
        to_member(),
        to_account("decided_by_id"),
        *decided(),
        CheckConstraint("minutes > 0", name="minutes"),
        CheckConstraint("computed_minutes >= 0", name="computed"),
        Index(
            "uq_attendance_overtime_claims_live",
            "tenant_id",
            "staff_member_id",
            "work_on",
            unique=True,
            postgresql_where=text("decision IS DISTINCT FROM 'refused'"),
        ),
    )

    staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    minutes: Mapped[int]
    computed_minutes: Mapped[int]
    reason: Mapped[str]
    decision: Mapped[Decision | None] = mapped_column(Choice(Decision))
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]


class ShiftSwap(CompanyRecord):
    __tablename__ = "attendance_shift_swaps"
    __table_args__ = company_table_args(
        Index("ix_attendance_shift_swaps_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        to_member("requester_staff_member_id"),
        to_member("cover_staff_member_id"),
        to_account("decided_by_id"),
        *decided(),
        one_of("cover_response", CoverResponse),
        CheckConstraint("requester_staff_member_id <> cover_staff_member_id", name="two_people"),
        CheckConstraint(
            "(cover_response IS NULL) = (cover_responded_at IS NULL)", name="cover_responded_at"
        ),
        Index(
            "uq_attendance_shift_swaps_open",
            "tenant_id",
            "requester_staff_member_id",
            "work_on",
            unique=True,
            postgresql_where=text("decision IS NULL"),
        ),
    )

    requester_staff_member_id: Mapped[UUID]
    cover_staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    reason: Mapped[str]
    cover_response: Mapped[CoverResponse | None] = mapped_column(Choice(CoverResponse))
    cover_responded_at: Mapped[datetime | None]
    decision: Mapped[Decision | None] = mapped_column(Choice(Decision))
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]


class AttendanceSettings(CompanyRecord):
    __tablename__ = "attendance_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("late_grace_minutes BETWEEN 0 AND 120", name="grace"),
        CheckConstraint("overtime_min_minutes BETWEEN 1 AND 240", name="overtime_min"),
        CheckConstraint("overtime_monthly_cap_minutes >= 0", name="overtime_cap"),
        CheckConstraint("overtime_rate_bps >= 10000", name="overtime_rate"),
    )

    late_grace_minutes: Mapped[int] = mapped_column(server_default=text("10"))
    overtime_min_minutes: Mapped[int] = mapped_column(server_default=text("15"))
    overtime_monthly_cap_minutes: Mapped[int] = mapped_column(server_default=text("1200"))
    overtime_needs_approval: Mapped[bool] = mapped_column(server_default=text("true"))
    overtime_rate_bps: Mapped[int] = mapped_column(server_default=text("20000"))


class LateReview(CompanyRecord):
    __tablename__ = "attendance_late_reviews"
    __table_args__ = company_table_args(
        to_member(),
        to_account("waived_by_id"),
        UniqueConstraint("tenant_id", "staff_member_id", "work_on"),
    )

    staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    reason: Mapped[str | None]
    waived: Mapped[bool] = mapped_column(server_default=text("false"))
    waived_by_id: Mapped[UUID | None]


class WorkPlace(CompanyRecord):
    __tablename__ = "attendance_work_places"
    __table_args__ = company_table_args(
        to_member(),
        UniqueConstraint("tenant_id", "staff_member_id", "work_on"),
        one_of("location", WorkLocation),
    )

    staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    location: Mapped[WorkLocation] = mapped_column(Choice(WorkLocation))
