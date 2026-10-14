from datetime import datetime
from uuid import UUID

from sqlalchemy import ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.notifications.rules import Kind


def to_account() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", "account_id"], ["accounts.tenant_id", "accounts.id"])


class Notification(CompanyRecord):
    __tablename__ = "notifications"
    __table_args__ = company_table_args(
        to_account(),
        UniqueConstraint("tenant_id", "account_id", "dedupe_key"),
        Index(
            "ix_notifications_tenant_id_account_id_created_at",
            "tenant_id",
            "account_id",
            "created_at",
        ),
        Index(
            "ix_notifications_tenant_id_account_id_unread",
            "tenant_id",
            "account_id",
            postgresql_where=text("read_at IS NULL"),
        ),
        one_of("kind", Kind),
        audited=False,
    )

    account_id: Mapped[UUID]
    kind: Mapped[Kind] = mapped_column(Choice(Kind))
    title: Mapped[str]
    body: Mapped[str]
    link: Mapped[str | None]
    dedupe_key: Mapped[str | None]
    read_at: Mapped[datetime | None]


class NotificationPreference(CompanyRecord):
    __tablename__ = "notification_preferences"
    __table_args__ = company_table_args(
        to_account(), UniqueConstraint("tenant_id", "account_id", "kind"), one_of("kind", Kind)
    )

    account_id: Mapped[UUID]
    kind: Mapped[Kind] = mapped_column(Choice(Kind))
    in_app: Mapped[bool]
    email: Mapped[bool]


class OutgoingEmail(CompanyRecord):
    __tablename__ = "outgoing_emails"
    __table_args__ = company_table_args(
        to_account(),
        UniqueConstraint("tenant_id", "account_id", "dedupe_key"),
        one_of("kind", Kind),
        audited=False,
    )

    account_id: Mapped[UUID]
    kind: Mapped[Kind] = mapped_column(Choice(Kind))
    to_address: Mapped[str]
    subject: Mapped[str]
    body: Mapped[str]
    dedupe_key: Mapped[str | None]
    sent_at: Mapped[datetime | None]
    provider_id: Mapped[str | None]
