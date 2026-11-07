from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, Numeric, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.recruitment.rules import Employment, OpeningStatus, Stage


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


class Opening(CompanyRecord):
    __tablename__ = "recruit_openings"
    __table_args__ = company_table_args(
        Index("ix_recruit_openings_tenant_id_opened_at_id", "tenant_id", "opened_at", "id"),
        ForeignKeyConstraint(
            ["tenant_id", "department_id"], ["departments.tenant_id", "departments.id"]
        ),
        to_account("requested_by_id"),
        one_of("employment_type", Employment),
        one_of("status", OpeningStatus),
        CheckConstraint("length(title) BETWEEN 1 AND 120", name="title"),
        CheckConstraint("seats BETWEEN 1 AND 50", name="seats"),
        CheckConstraint(
            "employment_type IN ('full_time', 'part_time', 'contract', 'intern')", name="type"
        ),
        CheckConstraint("(status = 'closed') = (closed_at IS NOT NULL)", name="closed"),
    )

    title: Mapped[str]
    department_id: Mapped[UUID | None]
    seats: Mapped[int]
    employment_type: Mapped[Employment] = mapped_column(Choice(Employment))
    reason: Mapped[str]
    requested_by_id: Mapped[UUID | None]
    status: Mapped[OpeningStatus] = mapped_column(
        Choice(OpeningStatus), server_default=text("'open'")
    )
    opened_at: Mapped[datetime]
    closed_at: Mapped[datetime | None]


class Candidate(CompanyRecord):
    __tablename__ = "recruit_candidates"
    __table_args__ = company_table_args(
        Index("ix_recruit_candidates_tenant_id_applied_at_id", "tenant_id", "applied_at", "id"),
        ForeignKeyConstraint(
            ["tenant_id", "opening_id"], ["recruit_openings.tenant_id", "recruit_openings.id"]
        ),
        ForeignKeyConstraint(
            ["tenant_id", "staff_member_id"], ["staff_members.tenant_id", "staff_members.id"]
        ),
        to_account("withdrawn_by_id"),
        one_of("stage", Stage),
        CheckConstraint("length(full_name) BETWEEN 1 AND 120", name="name"),
        CheckConstraint("experience_years BETWEEN 0 AND 60", name="experience"),
        CheckConstraint("(stage = 'joined') = (staff_member_id IS NOT NULL)", name="joined"),
        CheckConstraint("(stage = 'rejected') = (rejected_reason IS NOT NULL)", name="rejected"),
        CheckConstraint(
            "left_stage IN ('applied', 'screened', 'interview', 'offer', 'verification')",
            name="left_stage",
        ),
        CheckConstraint("(stage = 'rejected') = (left_stage IS NOT NULL)", name="left"),
        CheckConstraint(
            "stage = 'rejected' OR (withdrawn_at IS NULL AND withdrawn_by_id IS NULL)",
            name="withdrawn",
        ),
        Index(
            "uq_recruit_candidates_staff_member_id",
            "tenant_id",
            "staff_member_id",
            unique=True,
            postgresql_where=text("staff_member_id IS NOT NULL"),
        ),
        Index("ix_recruit_candidates_tenant_id_opening_id", "tenant_id", "opening_id"),
    )

    opening_id: Mapped[UUID]
    full_name: Mapped[str]
    experience_years: Mapped[Decimal] = mapped_column(Numeric(4, 1))
    source: Mapped[str]
    note: Mapped[str]
    stage: Mapped[Stage] = mapped_column(Choice(Stage), server_default=text("'applied'"))
    rejected_reason: Mapped[str | None]
    left_stage: Mapped[Stage | None] = mapped_column(Choice(Stage))
    withdrawn_at: Mapped[datetime | None]
    withdrawn_by_id: Mapped[UUID | None]
    staff_member_id: Mapped[UUID | None]
    applied_at: Mapped[datetime]
    joined_at: Mapped[datetime | None]


class Event(CompanyRecord):
    __tablename__ = "recruit_events"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "candidate_id"], ["recruit_candidates.tenant_id", "recruit_candidates.id"]
        ),
        to_account("actor_id"),
        CheckConstraint(
            "to_stage IN ('applied', 'screened', 'interview', 'offer', 'verification',"
            " 'joined', 'rejected', 'withdrawn')",
            name="to_stage",
        ),
        Index("ix_recruit_events_tenant_id_candidate_id", "tenant_id", "candidate_id"),
        access="append",
    )

    candidate_id: Mapped[UUID]
    from_stage: Mapped[str | None]
    to_stage: Mapped[str]
    actor_id: Mapped[UUID | None]
    note: Mapped[str | None]
    occurred_at: Mapped[datetime]
