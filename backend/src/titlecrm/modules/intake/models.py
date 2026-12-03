from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import REAL, CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of, words_index


class MessageStatus(StrEnum):
    NEW = "new"
    DRAFTED = "drafted"
    DUPLICATE = "duplicate"
    DISMISSED = "dismissed"
    FAILED = "failed"


class DraftStatus(StrEnum):
    READY = "ready"
    NEEDS_REVIEW = "needs_review"
    CREATED = "created"
    DISMISSED = "dismissed"


class DraftKind(StrEnum):
    NEW_ORDER = "new_order"
    CHANGE = "change"
    CANCEL = "cancel"
    QUESTION = "question"
    NOT_ORDER = "not_order"


class Step(StrEnum):
    RECEIVED = "received"
    READ_EMAIL = "read_email"
    READ_FILES = "read_files"
    READ_WITH_CLAUDE = "read_with_claude"
    CHECKED = "checked"
    CHANGED = "changed"
    ORDER_CREATED = "order_created"
    RETRIED = "retried"
    DISMISSED = "dismissed"
    REOPENED = "reopened"
    RECOVERED = "recovered"
    MATCHED = "matched"


class AliasKind(StrEnum):
    CLIENT_ADDRESS = "client_address"
    PRODUCT = "product"
    COUNTY = "county"


class Result(StrEnum):
    DONE = "done"
    FAILED = "failed"
    SKIPPED = "skipped"


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_order(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["orders.tenant_id", "orders.id"], ondelete=f"SET NULL ({local})"
    )


class IntakeAddress(CompanyRecord):
    __tablename__ = "intake_addresses"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "local_part"),
        Index(
            "uq_intake_addresses_active", "tenant_id", unique=True, postgresql_where=text("active")
        ),
        Index("ix_intake_addresses_local_part", "local_part"),
        CheckConstraint("local_part ~ '^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$'", name="local_part"),
        CheckConstraint("active = (rotated_at IS NULL)", name="rotated"),
    )

    local_part: Mapped[str]
    active: Mapped[bool] = mapped_column(server_default=text("true"))
    rotated_at: Mapped[datetime | None]


class IntakeMessage(CompanyRecord):
    __tablename__ = "intake_messages"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "address_id"], ["intake_addresses.tenant_id", "intake_addresses.id"]
        ),
        ForeignKeyConstraint(
            ["tenant_id", "inbound_event_id"],
            ["inbound_events.tenant_id", "inbound_events.id"],
            ondelete="SET NULL (inbound_event_id)",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "duplicate_of_id"],
            ["intake_messages.tenant_id", "intake_messages.id"],
            ondelete="SET NULL (duplicate_of_id)",
        ),
        Index(
            "uq_intake_messages_rfc_message_id",
            "tenant_id",
            "rfc_message_id",
            unique=True,
            postgresql_where=text("status <> 'duplicate'"),
        ),
        Index("ix_intake_messages_tenant_id_content_hash", "tenant_id", "content_hash"),
        Index("ix_intake_messages_tenant_id_inbound_event_id", "tenant_id", "inbound_event_id"),
        Index("ix_intake_messages_tenant_id_received_at_id", "tenant_id", "received_at", "id"),
        one_of("status", MessageStatus),
        CheckConstraint("(status = 'failed') = (failure_reason IS NOT NULL)", name="failure"),
        CheckConstraint("raw_size >= 0 AND attachments_dropped >= 0", name="sizes"),
        CheckConstraint("dmarc IN ('pass', 'fail', 'unknown')", name="dmarc"),
        audited=False,
    )

    address_id: Mapped[UUID]
    inbound_event_id: Mapped[UUID | None]
    provider: Mapped[str]
    provider_event_id: Mapped[str]
    received_at: Mapped[datetime]
    from_address: Mapped[str]
    from_name: Mapped[str | None]
    to_address: Mapped[str]
    subject: Mapped[str]
    text_body: Mapped[str]
    rfc_message_id: Mapped[str | None]
    content_hash: Mapped[str]
    dmarc: Mapped[str] = mapped_column(server_default=text("'unknown'"))
    raw_key: Mapped[str | None]
    raw_size: Mapped[int]
    attachments_dropped: Mapped[int] = mapped_column(server_default=text("0"))
    status: Mapped[MessageStatus] = mapped_column(Choice(MessageStatus))
    failure_reason: Mapped[str | None]
    duplicate_of_id: Mapped[UUID | None]


class IntakeAttachment(CompanyRecord):
    __tablename__ = "intake_attachments"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "message_id"],
            ["intake_messages.tenant_id", "intake_messages.id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("tenant_id", "message_id", "position"),
        CheckConstraint("size >= 0 AND position >= 0", name="sizes"),
        CheckConstraint("role IN ('form', 'other', 'file')", name="role"),
        CheckConstraint(
            "read_state IN ('read', 'scanned', 'partly_scanned', 'unreadable', 'locked',"
            " 'not_a_document')",
            name="read_state",
        ),
        audited=False,
    )

    message_id: Mapped[UUID]
    position: Mapped[int]
    filename: Mapped[str]
    content_type: Mapped[str]
    size: Mapped[int]
    storage_key: Mapped[str]
    sha256: Mapped[str]
    role: Mapped[str | None]
    read_state: Mapped[str | None]
    page_count: Mapped[int | None]
    pages_kept: Mapped[int | None]


class IntakePage(CompanyRecord):
    __tablename__ = "intake_pages"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "attachment_id"],
            ["intake_attachments.tenant_id", "intake_attachments.id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("tenant_id", "attachment_id", "number"),
        CheckConstraint("number >= 1", name="number"),
        access="append",
        audited=False,
    )

    attachment_id: Mapped[UUID]
    number: Mapped[int]
    width: Mapped[float] = mapped_column(REAL)
    height: Mapped[float] = mapped_column(REAL)
    image_key: Mapped[str]
    thumb_key: Mapped[str]
    scanned: Mapped[bool]
    lines: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)


class IntakeEvent(CompanyRecord):
    __tablename__ = "intake_events"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "message_id"],
            ["intake_messages.tenant_id", "intake_messages.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "draft_id"],
            ["intake_drafts.tenant_id", "intake_drafts.id"],
            ondelete="SET NULL (draft_id)",
        ),
        to_account("actor_id"),
        Index("ix_intake_events_tenant_id_message_id_at", "tenant_id", "message_id", "at"),
        one_of("step", Step),
        one_of("result", Result),
        access="append",
        audited=False,
    )

    message_id: Mapped[UUID]
    draft_id: Mapped[UUID | None]
    at: Mapped[datetime]
    step: Mapped[Step] = mapped_column(Choice(Step))
    result: Mapped[Result] = mapped_column(Choice(Result))
    detail: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    actor_id: Mapped[UUID | None]


class IntakeAlias(CompanyRecord):
    __tablename__ = "intake_aliases"
    __table_args__ = company_table_args(
        UniqueConstraint(
            "tenant_id", "kind", "client_id", "text", postgresql_nulls_not_distinct=True
        ),
        ForeignKeyConstraint(
            ["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"], ondelete="CASCADE"
        ),
        ForeignKeyConstraint(
            ["tenant_id", "learned_from_draft_id"],
            ["intake_drafts.tenant_id", "intake_drafts.id"],
            ondelete="SET NULL (learned_from_draft_id)",
        ),
        to_account("by_id"),
        Index("ix_intake_aliases_tenant_id_target_id", "tenant_id", "target_id"),
        one_of("kind", AliasKind),
        CheckConstraint("length(text) BETWEEN 1 AND 320", name="text"),
        CheckConstraint("kind <> 'client_address' OR client_id IS NULL", name="address"),
        CheckConstraint("learned_via IN ('sender', 'forward')", name="learned_via"),
    )

    kind: Mapped[AliasKind] = mapped_column(Choice(AliasKind))
    client_id: Mapped[UUID | None]
    text: Mapped[str]
    target_id: Mapped[UUID]
    learned_from_draft_id: Mapped[UUID | None]
    by_id: Mapped[UUID | None]
    learned_via: Mapped[str | None]
    learned_dmarc: Mapped[str | None]


class IntakeDraft(CompanyRecord):
    __tablename__ = "intake_drafts"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "message_id"],
            ["intake_messages.tenant_id", "intake_messages.id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("tenant_id", "message_id", "position"),
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        ForeignKeyConstraint(["tenant_id", "product_id"], ["products.tenant_id", "products.id"]),
        ForeignKeyConstraint(
            ["tenant_id", "county_id"],
            ["counties.tenant_id", "counties.id"],
            ondelete="SET NULL (county_id)",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "client_alias_id"],
            ["intake_aliases.tenant_id", "intake_aliases.id"],
            ondelete="SET NULL (client_alias_id)",
            use_alter=True,
        ),
        to_order("duplicate_of_order_id"),
        to_order("order_id"),
        words_index(__tablename__, "lender"),
        to_account("decided_by_id"),
        Index("ix_intake_drafts_tenant_id_status_created_at", "tenant_id", "status", "created_at"),
        Index("ix_intake_drafts_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        Index("ix_intake_drafts_tenant_id_order_id", "tenant_id", "order_id"),
        Index(
            "ix_intake_drafts_tenant_id_read_client",
            "tenant_id",
            text("(read_values->>'client_id')"),
            "created_at",
        ),
        one_of("status", DraftStatus),
        one_of("kind", DraftKind),
        CheckConstraint("position >= 0", name="position"),
        CheckConstraint("tier IN ('standard', 'priority', 'rush')", name="tier"),
        CheckConstraint("status <> 'created' OR decided_at IS NOT NULL", name="created"),
        CheckConstraint("(status = 'dismissed') = (dismiss_reason IS NOT NULL)", name="dismissed"),
        CheckConstraint("reading IN ('reading', 'done')", name="reading"),
        CheckConstraint("client_via IN ('sender', 'forward')", name="client_via"),
        CheckConstraint("claude_check IN ('agreed', 'disagreed', 'several')", name="claude_check"),
        CheckConstraint("problem IN ('too_large', 'unreadable', 'not_fetched')", name="problem"),
    )

    message_id: Mapped[UUID]
    position: Mapped[int] = mapped_column(server_default=text("0"))
    kind: Mapped[DraftKind] = mapped_column(Choice(DraftKind), server_default=text("'new_order'"))
    status: Mapped[DraftStatus] = mapped_column(Choice(DraftStatus))
    client_id: Mapped[UUID | None]
    client_file_number: Mapped[str | None]
    product_id: Mapped[UUID | None]
    tier: Mapped[str] = mapped_column(server_default=text("'standard'"))
    property_street: Mapped[str | None]
    property_city: Mapped[str | None]
    property_state: Mapped[str | None]
    property_zip: Mapped[str | None]
    county_id: Mapped[UUID | None]
    buyers: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    sellers: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    evidence: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    corrected: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    duplicate_of_order_id: Mapped[UUID | None]
    order_id: Mapped[UUID | None]
    decided_by_id: Mapped[UUID | None]
    decided_at: Mapped[datetime | None]
    dismiss_reason: Mapped[str | None]
    parcel_number: Mapped[str | None]
    legal_description: Mapped[str | None]
    lender: Mapped[str | None]
    ordered_by_address: Mapped[str | None]
    ordered_by_name: Mapped[str | None]
    client_via: Mapped[str | None]
    client_alias_id: Mapped[UUID | None]
    forwarded_by_client: Mapped[bool] = mapped_column(server_default=text("false"))
    said: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    former_names: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    instructions: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    readings: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    reading: Mapped[str] = mapped_column(server_default=text("'done'"))
    applied: Mapped[bool] = mapped_column(server_default=text("false"))
    problem: Mapped[str | None]
    claude_check: Mapped[str | None]
    reasons: Mapped[list[str] | None] = mapped_column(JSONB)
    read_values: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    agreed: Mapped[bool | None]
