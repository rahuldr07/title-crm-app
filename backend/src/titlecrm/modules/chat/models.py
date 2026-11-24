from datetime import datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, Xid8, company_table_args, one_of


class Kind(StrEnum):
    DIRECT = "direct"
    ROOM = "room"
    GROUP = "group"
    ANNOUNCE = "announce"
    ORDER = "order"


class WhoAdds(StrEnum):
    OWNERS = "owners"
    ANYONE = "anyone"


class MemberRole(StrEnum):
    OWNER = "owner"
    MEMBER = "member"


class Reaction(StrEnum):
    THUMBS_UP = "👍"
    DONE = "✅"
    LOOKING = "👀"
    THANKS = "🙏"


def to_account(local: str = "account_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_conversation(name: str | None = None) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "conversation_id"],
        ["chat_conversations.tenant_id", "chat_conversations.id"],
        ondelete="CASCADE",
        name=name,
    )


def to_message(name: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "conversation_id", "message_id"],
        ["chat_messages.tenant_id", "chat_messages.conversation_id", "chat_messages.id"],
        ondelete="CASCADE",
        name=name,
    )


def to_seq(name: str | None = None) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "conversation_id", "seq"],
        ["chat_messages.tenant_id", "chat_messages.conversation_id", "chat_messages.seq"],
        ondelete="CASCADE",
        name=name,
    )


def changed() -> Mapped[str]:
    return mapped_column(Xid8(), server_default=text("pg_current_xact_id()"))


def kind_is(kind: Kind) -> str:
    return f"kind = '{kind.value}'"


class Conversation(CompanyRecord):
    __tablename__ = "chat_conversations"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "department_id"], ["departments.tenant_id", "departments.id"]
        ),
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        to_account("direct_a"),
        to_account("direct_b"),
        to_account("created_by"),
        UniqueConstraint("tenant_id", "direct_a", "direct_b"),
        Index(
            "uq_chat_conversations_room",
            "tenant_id",
            "department_id",
            unique=True,
            postgresql_where=text(kind_is(Kind.ROOM)),
        ),
        Index(
            "uq_chat_conversations_announce",
            "tenant_id",
            unique=True,
            postgresql_where=text(kind_is(Kind.ANNOUNCE)),
        ),
        Index(
            "uq_chat_conversations_order",
            "tenant_id",
            "order_id",
            unique=True,
            postgresql_where=text(kind_is(Kind.ORDER)),
        ),
        one_of("kind", Kind),
        one_of("who_adds", WhoAdds),
        CheckConstraint(
            "(kind = 'direct' AND direct_a < direct_b)"
            " OR (kind <> 'direct' AND direct_a IS NULL AND direct_b IS NULL)",
            name="direct",
        ),
        CheckConstraint(
            "kind <> 'group' OR char_length(title) BETWEEN 1 AND 60", name="group_title"
        ),
        Index("ix_chat_conversations_tenant_id_created_by", "tenant_id", "created_by"),
        access="edit",
    )

    kind: Mapped[Kind] = mapped_column(Choice(Kind))
    title: Mapped[str | None]
    department_id: Mapped[UUID | None]
    order_id: Mapped[UUID | None]
    direct_a: Mapped[UUID | None]
    direct_b: Mapped[UUID | None]
    who_adds: Mapped[WhoAdds] = mapped_column(Choice(WhoAdds), server_default=text("'owners'"))
    created_by: Mapped[UUID | None]
    retired_at: Mapped[datetime | None]


class Counter(CompanyRecord):
    __tablename__ = "chat_counters"
    __table_args__ = company_table_args(
        to_conversation(), UniqueConstraint("tenant_id", "conversation_id"), audited=False
    )

    conversation_id: Mapped[UUID]
    last_seq: Mapped[int] = mapped_column(server_default=text("0"))
    last_message_at: Mapped[datetime | None]
    changed_xid: Mapped[str] = changed()


class Member(CompanyRecord):
    __tablename__ = "chat_members"
    __table_args__ = company_table_args(
        to_conversation(),
        to_account(),
        UniqueConstraint("tenant_id", "conversation_id", "account_id"),
        Index(
            "ix_chat_members_current",
            "tenant_id",
            "account_id",
            postgresql_where=text("left_at IS NULL"),
        ),
        one_of("role", MemberRole),
        access="edit",
    )

    conversation_id: Mapped[UUID]
    account_id: Mapped[UUID]
    role: Mapped[MemberRole] = mapped_column(Choice(MemberRole), server_default=text("'member'"))
    joined_at: Mapped[datetime] = mapped_column(server_default=text("now()"))
    left_at: Mapped[datetime | None]
    changed_xid: Mapped[str] = changed()


class MemberState(CompanyRecord):
    __tablename__ = "chat_member_state"
    __table_args__ = company_table_args(
        to_conversation("fk_chat_member_state_conversation"),
        to_account(),
        UniqueConstraint("tenant_id", "conversation_id", "account_id"),
        Index(
            "ix_chat_member_state_tenant_id_account_id_changed_xid",
            "tenant_id",
            "account_id",
            "changed_xid",
        ),
        audited=False,
    )

    conversation_id: Mapped[UUID]
    account_id: Mapped[UUID]
    last_read_seq: Mapped[int] = mapped_column(server_default=text("0"))
    muted_until: Mapped[datetime | None]
    pinned: Mapped[bool] = mapped_column(server_default=text("false"))
    hidden: Mapped[bool] = mapped_column(server_default=text("false"))
    changed_xid: Mapped[str] = changed()


class Message(CompanyRecord):
    __tablename__ = "chat_messages"
    __table_args__ = company_table_args(
        to_conversation(),
        to_account("author_id"),
        to_account("removed_by"),
        UniqueConstraint("tenant_id", "conversation_id", "seq"),
        UniqueConstraint("tenant_id", "conversation_id", "id"),
        UniqueConstraint("tenant_id", "author_id", "client_id"),
        Index(
            "ix_chat_messages_tenant_id_author_id_created_at",
            "tenant_id",
            "author_id",
            "created_at",
        ),
        Index(
            "ix_chat_messages_tenant_id_conversation_id_changed_xid",
            "tenant_id",
            "conversation_id",
            "changed_xid",
        ),
        CheckConstraint("char_length(body) BETWEEN 1 AND 4000", name="body"),
        audited=False,
    )

    conversation_id: Mapped[UUID]
    seq: Mapped[int]
    author_id: Mapped[UUID]
    body: Mapped[str]
    reply_to_seq: Mapped[int | None]
    client_id: Mapped[UUID]
    edited_at: Mapped[datetime | None]
    removed_at: Mapped[datetime | None]
    removed_by: Mapped[UUID | None]
    changed_xid: Mapped[str] = changed()


class Mention(CompanyRecord):
    __tablename__ = "chat_mentions"
    __table_args__ = company_table_args(
        to_seq(),
        to_account(),
        Index(
            "ix_chat_mentions_tenant_id_account_id_conversation_id_seq",
            "tenant_id",
            "account_id",
            "conversation_id",
            "seq",
        ),
        audited=False,
    )

    conversation_id: Mapped[UUID]
    seq: Mapped[int]
    account_id: Mapped[UUID]


class MessageOrder(CompanyRecord):
    __tablename__ = "chat_message_orders"
    __table_args__ = company_table_args(
        to_seq("fk_chat_message_orders_message"),
        ForeignKeyConstraint(["tenant_id", "order_id"], ["orders.tenant_id", "orders.id"]),
        audited=False,
    )

    conversation_id: Mapped[UUID]
    seq: Mapped[int]
    order_id: Mapped[UUID]


class Revision(CompanyRecord):
    __tablename__ = "chat_message_revisions"
    __table_args__ = company_table_args(
        to_message("fk_chat_message_revisions_message"),
        to_account("changed_by"),
        CheckConstraint("char_length(body) BETWEEN 1 AND 4000", name="body"),
        audited=False,
    )

    conversation_id: Mapped[UUID]
    message_id: Mapped[UUID]
    body: Mapped[str]
    changed_at: Mapped[datetime] = mapped_column(server_default=text("now()"))
    changed_by: Mapped[UUID]


class MessageReaction(CompanyRecord):
    __tablename__ = "chat_reactions"
    __table_args__ = company_table_args(
        to_message("fk_chat_reactions_message"),
        to_account(),
        UniqueConstraint("tenant_id", "message_id", "account_id", "emoji"),
        one_of("emoji", Reaction),
        audited=False,
    )

    conversation_id: Mapped[UUID]
    message_id: Mapped[UUID]
    account_id: Mapped[UUID]
    emoji: Mapped[Reaction] = mapped_column(Choice(Reaction))


class Settings(CompanyRecord):
    __tablename__ = "chat_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("retention_days IS NULL OR retention_days >= 1", name="retention_days"),
    )

    retention_days: Mapped[int | None]
    mentions_break_mute: Mapped[bool] = mapped_column(server_default=text("true"))
