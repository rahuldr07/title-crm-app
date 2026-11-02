from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.petty_cash.rules import EntryKind


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_box() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "box_id"], ["petty_boxes.tenant_id", "petty_boxes.id"]
    )


class Box(CompanyRecord):
    __tablename__ = "petty_boxes"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "custodian_staff_id"], ["staff_members.tenant_id", "staff_members.id"]
        ),
        CheckConstraint("length(name) BETWEEN 1 AND 80", name="name"),
        CheckConstraint("float_amount >= 0", name="float"),
        CheckConstraint("entry_limit > 0", name="limit"),
        CheckConstraint("count_every_days BETWEEN 1 AND 90", name="count_every"),
        Index(
            "uq_petty_boxes_tenant_id_lower_name",
            "tenant_id",
            func.lower("name"),
            unique=True,
            postgresql_where=text("retired_at IS NULL"),
        ),
    )

    name: Mapped[str]
    custodian_staff_id: Mapped[UUID]
    float_amount: Mapped[Decimal]
    entry_limit: Mapped[Decimal]
    count_every_days: Mapped[int]
    next_voucher: Mapped[int] = mapped_column(server_default=text("1"))
    retired_at: Mapped[datetime | None]


class Entry(CompanyRecord):
    __tablename__ = "petty_entries"
    __table_args__ = company_table_args(
        Index(
            "ix_petty_entries_tenant_id_box_id_occurred_on_voucher",
            "tenant_id",
            "box_id",
            "occurred_on",
            "voucher",
        ),
        to_box(),
        to_account("recorded_by_id"),
        UniqueConstraint("tenant_id", "box_id", "voucher"),
        one_of("kind", EntryKind),
        CheckConstraint("amount > 0", name="amount"),
        CheckConstraint("length(what) BETWEEN 1 AND 200", name="what"),
        access="append",
    )

    box_id: Mapped[UUID]
    voucher: Mapped[int]
    kind: Mapped[EntryKind] = mapped_column(Choice(EntryKind))
    what: Mapped[str]
    party: Mapped[str | None]
    amount: Mapped[Decimal]
    occurred_on: Mapped[date]
    receipt: Mapped[bool] = mapped_column(server_default=text("false"))
    recorded_by_id: Mapped[UUID | None]


class Count(CompanyRecord):
    __tablename__ = "petty_counts"
    __table_args__ = company_table_args(
        to_box(),
        to_account("counted_by_id"),
        CheckConstraint("counted >= 0", name="counted"),
        CheckConstraint("variance = counted - expected", name="variance"),
        Index("ix_petty_counts_tenant_id_box_id_counted_at", "tenant_id", "box_id", "counted_at"),
        access="append",
    )

    box_id: Mapped[UUID]
    counted: Mapped[Decimal]
    expected: Mapped[Decimal]
    variance: Mapped[Decimal]
    counted_by_id: Mapped[UUID | None]
    note: Mapped[str | None]
    counted_at: Mapped[datetime]
