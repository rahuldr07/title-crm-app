from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, StringConstraints

from titlecrm.core.schemas import Instant, NotBool, Text
from titlecrm.modules.chat.models import Kind, MemberRole, Reaction, WhoAdds
from titlecrm.modules.chat.rules import GROUP_MAX, PAGE, TITLE_MAX, State

MUTE_MAX = 60 * 24 * 30

Body = Annotated[Text, Field(max_length=20000)]
Title = Annotated[
    Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_MAX)
]
Seq = Annotated[int, Field(ge=0), NotBool]


class PersonOut(BaseModel):
    account_id: UUID
    name: str


class PersonPage(BaseModel):
    people: list[PersonOut]
    next_after: UUID | None


class PageFilter(BaseModel):
    after: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = PAGE


class LastMessageOut(BaseModel):
    id: UUID
    seq: int
    author_id: UUID
    author_name: str | None
    line: str
    removed: bool
    created_at: Instant


class ConversationOut(BaseModel):
    id: UUID
    kind: Kind
    title: str
    department_id: UUID | None
    order_id: UUID | None
    direct_with: UUID | None
    who_adds: WhoAdds
    role: MemberRole | None
    member_count: int
    last_seq: int
    last_message_at: Instant | None
    last_read_seq: int
    unread: int
    mentions: int
    muted: bool
    muted_until: Instant | None = Field(
        description="When the mute ends; null when not muted or muted until turned back on"
        " (stored as 'infinity')."
    )
    pinned: bool
    hidden: bool
    last_message: LastMessageOut | None


class OrderCardOut(BaseModel):
    id: UUID
    number: str
    client: str
    address: str
    status: str
    holder: str | None
    due_at: Instant
    delivered_at: Instant | None
    works: bool


class ChatMessageOut(BaseModel):
    id: UUID
    seq: int
    conversation_id: UUID
    author_id: UUID
    body: str
    mentions: list[UUID]
    orders: list[OrderCardOut]
    reply_to_seq: int | None
    client_id: UUID
    edited_at: Instant | None
    removed_at: Instant | None
    created_at: Instant
    reactions: dict[str, list[UUID]]


class ChatMessagePage(BaseModel):
    messages: list[ChatMessageOut]
    more: bool


class MessageFilter(BaseModel):
    before_seq: Annotated[int, Field(ge=1)] | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = PAGE


class SeenFilter(BaseModel):
    seq: Annotated[int, Field(ge=1)]


class SeenOut(BaseModel):
    seen: list[PersonOut]
    total: int


class UnreadOut(BaseModel):
    direct: int
    mentions: int


class PresenceFilter(BaseModel):
    ids: Annotated[list[UUID], Field(min_length=1, max_length=200)]


class PresenceOut(BaseModel):
    account_id: UUID
    state: State
    sentence: str
    order_id: UUID | None
    since: Instant | None
    until: date | None
    back: Instant | None
    order: str | None
    stage: str | None


OPEN_PATTERN = (
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:[0-9]{1,15}$"
)


class SyncFilter(BaseModel):
    since: Annotated[Text, Field(max_length=200)] | None = Field(
        default=None,
        description="The cursor from the last sync: a transaction watermark, the same size for"
        " any number of conversations. Empty for a full list.",
    )
    open: Annotated[list[Annotated[str, Field(pattern=OPEN_PATTERN)]], Field(max_length=10)] = (
        Field(
            default_factory=list,
            description="Open conversations as '<conversation id>:<last seq held>'; each gets the"
            " messages after that seq and the ones changed since the cursor.",
        )
    )


class SyncCursor(BaseModel):
    x: Annotated[int, Field(ge=0, lt=2**63)]


class SyncOut(BaseModel):
    cursor: str
    conversations: list[ConversationOut]
    gone: list[UUID]
    messages: dict[UUID, list[ChatMessageOut]]
    reset: bool


class DirectOpen(BaseModel):
    account_id: UUID


class GroupCreate(BaseModel):
    title: Title
    member_ids: Annotated[list[UUID], Field(max_length=GROUP_MAX)]
    who_adds: WhoAdds = WhoAdds.OWNERS


class ConversationUpdate(BaseModel):
    title: Title | None = None
    who_adds: WhoAdds | None = None


class MembersCreate(BaseModel):
    account_ids: Annotated[list[UUID], Field(min_length=1, max_length=GROUP_MAX)]


class ReadUpdate(BaseModel):
    seq: Seq


class MuteUpdate(BaseModel):
    duration: Literal["off", "forever"] | Annotated[int, Field(ge=1, le=MUTE_MAX), NotBool] = Field(
        description="Minutes to mute for, 'forever' to mute until turned back on,"
        " or 'off' to unmute."
    )


class FlagUpdate(BaseModel):
    on: StrictBool


class MessageCreate(BaseModel):
    body: Body
    client_id: UUID
    reply_to_seq: Annotated[int, Field(ge=1)] | None = None


class MessageUpdate(BaseModel):
    body: Body


class ReactionUpdate(BaseModel):
    emoji: Reaction


class OrderThreadOut(BaseModel):
    conversation_id: UUID | None
    messages: int
    card: OrderCardOut


class ChatNoteCreate(BaseModel):
    order_id: UUID
