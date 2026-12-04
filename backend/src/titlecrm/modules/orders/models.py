from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import (
    Choice,
    CompanyRecord,
    bare_index,
    company_table_args,
    one_of,
    words_index,
)
from titlecrm.modules.orders.rules import (
    ChargeKind,
    Logged,
    PaidHow,
    Stage,
    StageStatus,
    Tier,
)


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


class Order(CompanyRecord):
    __tablename__ = "orders"
    __table_args__ = company_table_args(
        words_index(__tablename__, "property_street"),
        words_index(__tablename__, "property_city"),
        words_index(__tablename__, "property_zip"),
        words_index(__tablename__, "instructions"),
        bare_index(__tablename__, "number"),
        bare_index(__tablename__, "parcel_number"),
        bare_index(__tablename__, "client_file_number"),
        UniqueConstraint("tenant_id", "number"),
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        ForeignKeyConstraint(["tenant_id", "product_id"], ["products.tenant_id", "products.id"]),
        ForeignKeyConstraint(
            ["tenant_id", "status_code"], ["order_statuses.tenant_id", "order_statuses.code"]
        ),
        ForeignKeyConstraint(
            ["tenant_id", "resume_status_code"],
            ["order_statuses.tenant_id", "order_statuses.code"],
        ),
        ForeignKeyConstraint(
            ["tenant_id", "county_id"],
            ["counties.tenant_id", "counties.id"],
            ondelete="SET NULL (county_id)",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "rate_card_id"],
            ["rate_cards.tenant_id", "rate_cards.id"],
            ondelete="SET NULL (rate_card_id)",
        ),
        to_account("created_by_id"),
        to_account("cancelled_by_id"),
        to_account("reopened_by_id"),
        Index("ix_orders_tenant_id_status_code_due_at", "tenant_id", "status_code", "due_at"),
        Index("ix_orders_tenant_id_client_id_received_at", "tenant_id", "client_id", "received_at"),
        Index("ix_orders_tenant_id_client_file_number", "tenant_id", "client_file_number"),
        Index("ix_orders_tenant_id_received_at_id", "tenant_id", "received_at", "id"),
        Index(
            "ix_orders_open_due",
            "tenant_id",
            "due_at",
            postgresql_where=text("status_code NOT IN ('sent', 'canceled') AND paused_at IS NULL"),
        ),
        Index(
            "ix_orders_open",
            "tenant_id",
            "due_at",
            postgresql_where=text("status_code NOT IN ('sent', 'canceled')"),
        ),
        Index("ix_orders_tenant_id_due_at_id", "tenant_id", "due_at", "id"),
        Index(
            "ix_orders_delivered_moment",
            "tenant_id",
            text("coalesce(delivered_at, received_at)"),
            "id",
            postgresql_where=text("status_code = 'sent'"),
        ),
        Index(
            "ix_orders_delivered",
            "tenant_id",
            "delivered_at",
            postgresql_where=text("status_code = 'sent' AND delivered_at IS NOT NULL"),
        ),
        one_of("tier", Tier),
        CheckConstraint("fee >= 0", name="fee"),
        CheckConstraint(
            "delivery_method IN ('email', 'qualia', 'titleflow')", name="delivery_method"
        ),
        CheckConstraint("lock_version >= 0", name="lock_version"),
        CheckConstraint("paused_working_seconds >= 0", name="paused_working_seconds"),
        CheckConstraint("promise_hours >= 1 AND turnaround_hours >= 1", name="hours"),
        CheckConstraint(
            "(status_code = 'canceled') = (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)",
            name="canceled_has_reason",
        ),
        CheckConstraint("reopened_at IS NULL OR reopen_reason IS NOT NULL", name="reopen_reason"),
    )

    number: Mapped[str]
    client_id: Mapped[UUID]
    product_id: Mapped[UUID]
    client_file_number: Mapped[str | None]
    tier: Mapped[Tier] = mapped_column(Choice(Tier))
    status_code: Mapped[str]
    resume_status_code: Mapped[str | None]
    property_street: Mapped[str]
    property_city: Mapped[str]
    property_state: Mapped[str]
    property_zip: Mapped[str | None]
    county_id: Mapped[UUID | None]
    received_at: Mapped[datetime]
    promise_hours: Mapped[int]
    turnaround_hours: Mapped[int]
    due_at: Mapped[datetime]
    paused_at: Mapped[datetime | None]
    paused_working_seconds: Mapped[int] = mapped_column(server_default=text("0"))
    pause_clock: Mapped[dict[str, Any] | None]
    deadline_zone: Mapped[str] = mapped_column(server_default=text("'America/New_York'"))
    rate_card_id: Mapped[UUID | None]
    fee: Mapped[Decimal]
    fee_breakdown: Mapped[dict[str, Any]]
    delivered_at: Mapped[datetime | None]
    delivery_method: Mapped[str | None]
    parcel_number: Mapped[str | None]
    effective_on: Mapped[date | None]
    instructions: Mapped[str | None]
    cancelled_at: Mapped[datetime | None]
    cancelled_by_id: Mapped[UUID | None]
    cancel_reason: Mapped[str | None]
    cancel_note: Mapped[str | None]
    reopened_at: Mapped[datetime | None]
    reopened_by_id: Mapped[UUID | None]
    reopen_reason: Mapped[str | None]
    reopen_note: Mapped[str | None]
    lock_version: Mapped[int] = mapped_column(server_default=text("0"))
    created_by_id: Mapped[UUID | None]
    give_out_pending: Mapped[bool] = mapped_column(server_default=text("false"))


class OrderStage(CompanyRecord):
    __tablename__ = "order_stages"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        to_account("finished_by_id"),
        to_account("assignee_id"),
        to_account("placed_by_id"),
        UniqueConstraint("tenant_id", "order_id", "stage"),
        one_of("stage", Stage),
        one_of("status", StageStatus),
        CheckConstraint(
            "placement_source IN ('auto', 'manual', 'replaced', 'given_out')",
            name="placement_source",
        ),
        CheckConstraint(
            "(assignee_id IS NULL) = (planned_on IS NULL)"
            " AND (assignee_id IS NULL) = (placed_at IS NULL)"
            " AND (assignee_id IS NULL) = (placement_source IS NULL)",
            name="placed_together",
        ),
        CheckConstraint(
            "assignee_id IS NOT NULL OR (override_reason IS NULL AND cardinality(overridden) = 0)",
            name="override_needs_placement",
        ),
        Index(
            "ix_order_stages_tenant_id_assignee_id_planned_on",
            "tenant_id",
            "assignee_id",
            "planned_on",
            postgresql_where=text("assignee_id IS NOT NULL"),
        ),
        Index(
            "ix_order_stages_tenant_id_planned_on",
            "tenant_id",
            "planned_on",
            postgresql_where=text("assignee_id IS NOT NULL"),
        ),
        Index(
            "ix_order_stages_assignee_order",
            "tenant_id",
            "assignee_id",
            "order_id",
            postgresql_where=text("assignee_id IS NOT NULL"),
        ),
        Index(
            "ix_order_stages_finished_by",
            "tenant_id",
            "finished_by_id",
            postgresql_where=text("finished_by_id IS NOT NULL"),
        ),
        Index(
            "ix_order_stages_waiting",
            "tenant_id",
            "order_id",
            postgresql_where=text("assignee_id IS NULL AND status <> 'finished'"),
        ),
        CheckConstraint(
            "(status = 'finished') = (finished_at IS NOT NULL)", name="finished_has_time"
        ),
        CheckConstraint(
            "working_since IS NULL OR (assignee_id IS NOT NULL AND status <> 'finished')",
            name="working_needs_holder",
        ),
        Index(
            "uq_order_stages_working",
            "tenant_id",
            "assignee_id",
            unique=True,
            postgresql_where=text("working_since IS NOT NULL"),
        ),
    )

    order_id: Mapped[UUID]
    stage: Mapped[Stage] = mapped_column(Choice(Stage))
    status: Mapped[StageStatus] = mapped_column(Choice(StageStatus))
    started_at: Mapped[datetime | None]
    working_since: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]
    finished_by_id: Mapped[UUID | None]
    checkpoint_at: Mapped[datetime | None]
    assignee_id: Mapped[UUID | None]
    planned_on: Mapped[date | None]
    placed_by_id: Mapped[UUID | None]
    placed_at: Mapped[datetime | None]
    placement_source: Mapped[str | None]
    placement_reason: Mapped[str | None]
    override_reason: Mapped[str | None]
    overridden: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    placement_trace: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )


class OrderEvent(CompanyRecord):
    __tablename__ = "order_events"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        to_account("actor_id"),
        Index(
            "ix_order_events_tenant_id_order_id_occurred_at", "tenant_id", "order_id", "occurred_at"
        ),
        one_of("kind", Logged),
        access="append",
        audited=False,
    )

    order_id: Mapped[UUID]
    kind: Mapped[Logged] = mapped_column(Choice(Logged))
    from_status_code: Mapped[str | None]
    to_status_code: Mapped[str | None]
    reason: Mapped[str | None]
    note: Mapped[str | None]
    data: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    actor_id: Mapped[UUID | None]
    occurred_at: Mapped[datetime]


class QualitySettings(CompanyRecord):
    __tablename__ = "quality_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("defect_threshold BETWEEN 1 AND 4", name="defect_threshold"),
    )

    rating_required: Mapped[bool] = mapped_column(server_default=text("true"))
    defect_threshold: Mapped[int] = mapped_column(server_default=text("3"))


class OrderRating(CompanyRecord):
    __tablename__ = "order_ratings"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        to_account("rated_id"),
        to_account("rater_id"),
        UniqueConstraint("tenant_id", "order_id", "stage"),
        Index("ix_order_ratings_tenant_id_rated_id_rated_at", "tenant_id", "rated_id", "rated_at"),
        Index("ix_order_ratings_tenant_id_rated_at", "tenant_id", "rated_at"),
        CheckConstraint("stage IN ('search', 'typing')", name="stage"),
        CheckConstraint(
            "accuracy BETWEEN 1 AND 5 AND completeness BETWEEN 1 AND 5 AND format BETWEEN 1 AND 5",
            name="scores",
        ),
        CheckConstraint("overall BETWEEN 1 AND 5", name="overall"),
        CheckConstraint("score BETWEEN 1 AND 5", name="score"),
        CheckConstraint("rater_id <> rated_id", name="no_self_rating"),
        CheckConstraint("revision >= 1", name="revision"),
    )

    order_id: Mapped[UUID]
    stage: Mapped[Stage] = mapped_column(Choice(Stage))
    rated_id: Mapped[UUID]
    rater_id: Mapped[UUID]
    accuracy: Mapped[int]
    completeness: Mapped[int]
    format: Mapped[int]
    score: Mapped[int]
    overall: Mapped[Decimal]
    defect: Mapped[bool]
    note: Mapped[str | None]
    rated_at: Mapped[datetime]
    revision: Mapped[int] = mapped_column(server_default=text("1"))


class OrderRatingRevision(CompanyRecord):
    __tablename__ = "order_rating_revisions"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "rating_id"], ["order_ratings.tenant_id", "order_ratings.id"]
        ),
        to_account("rater_id"),
        UniqueConstraint("tenant_id", "rating_id", "revision"),
        CheckConstraint("score BETWEEN 1 AND 5", name="score"),
        access="append",
        audited=False,
    )

    rating_id: Mapped[UUID]
    revision: Mapped[int]
    rater_id: Mapped[UUID]
    accuracy: Mapped[int]
    completeness: Mapped[int]
    format: Mapped[int]
    score: Mapped[int]
    overall: Mapped[Decimal]
    defect: Mapped[bool]
    note: Mapped[str | None]
    rated_at: Mapped[datetime]


def order_table_args(
    *items: CheckConstraint | ForeignKeyConstraint | Index, table: str
) -> tuple[Any, ...]:
    return company_table_args(
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        Index(f"ix_{table}_tenant_id_order_id", "tenant_id", "order_id"),
        *items,
    )


class OrderParty(CompanyRecord):
    __tablename__ = "order_parties"
    __table_args__ = order_table_args(
        CheckConstraint("role IN ('buyer', 'seller')", name="role"),
        words_index(__tablename__, "full_name"),
        table=__tablename__,
    )

    order_id: Mapped[UUID]
    role: Mapped[str]
    full_name: Mapped[str]
    position: Mapped[int]


class OrderNote(CompanyRecord):
    __tablename__ = "order_notes"
    __table_args__ = order_table_args(
        to_account("author_id"),
        CheckConstraint("length(body) <= 5000", name="body"),
        CheckConstraint("visibility IN ('internal', 'client_visible')", name="visibility"),
        table=__tablename__,
    )

    order_id: Mapped[UUID]
    author_id: Mapped[UUID]
    body: Mapped[str]
    visibility: Mapped[str] = mapped_column(server_default=text("'internal'"))
    removed_at: Mapped[datetime | None]


class OrderCost(CompanyRecord):
    __tablename__ = "order_costs"
    __table_args__ = order_table_args(
        CheckConstraint("amount >= 0", name="amount"),
        one_of("kind", ChargeKind),
        one_of("paid_how", PaidHow),
        to_account("recorded_by_id"),
        Index("ix_order_costs_tenant_id_recorded_by_id", "tenant_id", "recorded_by_id"),
        table=__tablename__,
    )

    order_id: Mapped[UUID]
    description: Mapped[str]
    amount: Mapped[Decimal]
    billable: Mapped[bool] = mapped_column(server_default=text("true"))
    kind: Mapped[ChargeKind] = mapped_column(Choice(ChargeKind), server_default=text("'other'"))
    payee: Mapped[str | None]
    paid_how: Mapped[PaidHow | None] = mapped_column(Choice(PaidHow))
    has_receipt: Mapped[bool] = mapped_column(server_default=text("false"))
    recorded_by_id: Mapped[UUID | None]
    removed_at: Mapped[datetime | None]


def to_status(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["order_statuses.tenant_id", "order_statuses.code"]
    )


class OrderWait(CompanyRecord):
    __tablename__ = "order_waits"
    __table_args__ = order_table_args(
        to_status("status_code"),
        to_status("from_status_code"),
        to_account("set_by_id"),
        to_account("ended_by_id"),
        CheckConstraint("waiting_on IN ('client', 'county', 'lead')", name="waiting_on"),
        Index(
            "uq_order_waits_open",
            "tenant_id",
            "order_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
        table=__tablename__,
    )

    order_id: Mapped[UUID]
    status_code: Mapped[str]
    from_status_code: Mapped[str]
    reason: Mapped[str | None]
    waiting_on: Mapped[str | None]
    started_at: Mapped[datetime]
    set_by_id: Mapped[UUID | None]
    ended_at: Mapped[datetime | None]
    ended_by_id: Mapped[UUID | None]
    end_note: Mapped[str | None]
