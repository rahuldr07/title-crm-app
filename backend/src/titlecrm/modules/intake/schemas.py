from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints

from titlecrm.core.schemas import Instant, Page, Text
from titlecrm.modules.intake.models import AliasKind, DraftKind, DraftStatus, Result, Step
from titlecrm.modules.intake.rules import Tier

Line = Annotated[Text, Field(min_length=1, max_length=200)]
Name = Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Names = Annotated[list[Name], Field(max_length=20)]
FieldName = Literal[
    "client_id",
    "client_file_number",
    "product_id",
    "tier",
    "property_street",
    "property_city",
    "property_state",
    "property_zip",
    "county_id",
    "buyers",
    "sellers",
    "parcel_number",
    "legal_description",
    "lender",
]
Fields = Annotated[list[FieldName], Field(max_length=14)]
Role = Literal["form", "other", "file"]
Reason = Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class AddressOut(BaseModel):
    address: str | None
    created_at: Instant | None
    can_rotate: bool
    automatic_paused: bool


class AutomaticChange(BaseModel):
    paused: StrictBool


class AttachmentOut(BaseModel):
    id: UUID
    filename: str
    content_type: str
    size: int


class MessageOut(BaseModel):
    id: UUID
    received_at: Instant
    from_address: str
    from_name: str | None
    to_address: str
    subject: str
    attachments: list[AttachmentOut]
    attachments_dropped: int


class SourceOut(BaseModel):
    document: str
    page: int | None
    box: list[float] | None
    line: int | None
    quote: str


class OptionOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    value: str | list[str]
    from_: Literal["form", "email", "other"] = Field(alias="from")
    source: SourceOut


class ReadingOut(BaseModel):
    state: Literal[
        "read",
        "unsure",
        "conflict",
        "missing",
        "unreadable",
        "confirmed",
        "chosen",
        "typed",
        "left_for_searcher",
    ]
    source: SourceOut | None
    options: list[OptionOut]
    by: Literal["rules", "claude"]


class InstructionOut(BaseModel):
    text: str
    source: SourceOut | None
    only_in_email: bool
    stages: list[str]


class ChangeOut(BaseModel):
    field: str
    order: str | None
    draft: str | None


class EventOut(BaseModel):
    at: Instant
    step: Step
    result: Result
    detail: dict[str, Any]
    by: str | None


class DraftOut(BaseModel):
    id: UUID
    status: DraftStatus
    message: MessageOut
    client_id: UUID | None
    client_file_number: str | None
    product_id: UUID | None
    tier: Tier
    property_street: str | None
    property_city: str | None
    property_state: str | None
    property_zip: str | None
    county_id: UUID | None
    buyers: list[str]
    sellers: list[str]
    evidence: dict[str, str]
    missing: list[str]
    corrected: list[str]
    duplicate_of_order_id: UUID | None
    duplicate_of_order_number: str | None
    order_id: UUID | None
    order_number: str | None
    decided_by_id: UUID | None
    decided_at: Instant | None
    dismiss_reason: str | None
    created_at: Instant
    parcel_number: str | None
    legal_description: str | None
    lender: str | None
    former_names: list[str]
    instructions: list[InstructionOut]
    readings: dict[str, ReadingOut]
    reading: Literal["reading", "done"]
    changes: list[ChangeOut]
    applied: bool
    duplicate_of_order_status: str | None
    duplicate_of_order_version: int | None
    duplicate_of_order_created_at: Instant | None
    problem: str | None
    ordered_by_address: str | None
    ordered_by_name: str | None
    client_via: Literal["sender", "forward"] | None
    forwarded_by_client: bool
    kind: DraftKind
    position: int
    orders_in_mail: int
    automatic: bool
    reasons: list[str] | None
    skipped: str | None


class ShadowOut(BaseModel):
    decided: int
    would_create: int
    right: int
    automatic: bool
    paused: bool


class DraftDetail(DraftOut):
    text_body: str
    history: list[EventOut]


class PageOut(BaseModel):
    id: UUID
    number: int
    ratio: float
    scanned: bool


class FileOut(AttachmentOut):
    role: Role | None
    read_state: str | None
    page_count: int | None
    pages_kept: int | None
    pages: list[PageOut]


class EmailOut(BaseModel):
    from_address: str
    from_name: str | None
    subject: str
    received_at: Instant
    lines: list[str]


class DocumentsOut(BaseModel):
    message_id: UUID
    email: EmailOut
    files: list[FileOut]


class OrderDocumentsOut(BaseModel):
    messages: list[DocumentsOut]
    readings: dict[str, ReadingOut]
    instructions: list[InstructionOut]
    legal_description: str | None
    lender: str | None
    former_names: list[str]
    applied_at: Instant | None
    history: list[EventOut]


class DraftFilter(Page):
    status: DraftStatus | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50


class AliasFilter(BaseModel):
    client_id: UUID


class AliasOut(BaseModel):
    id: UUID
    kind: AliasKind
    text: str
    target_id: UUID
    target_name: str | None
    learned_at: Instant
    by: str | None


class DraftChange(BaseModel):
    client_id: UUID | None = None
    client_file_number: Annotated[Text, Field(min_length=1, max_length=60)] | None = None
    product_id: UUID | None = None
    tier: Tier | None = None
    property_street: Line | None = None
    property_city: Line | None = None
    property_state: Annotated[Text, Field(pattern=r"^[A-Z]{2}$")] | None = None
    property_zip: Annotated[Text, Field(pattern=r"^[0-9]{5}(-[0-9]{4})?$")] | None = None
    county_id: UUID | None = None
    buyers: Names | None = None
    sellers: Names | None = None
    parcel_number: Annotated[Text, Field(min_length=1, max_length=60)] | None = None
    legal_description: Annotated[Text, Field(min_length=1, max_length=2000)] | None = None
    lender: Annotated[Text, Field(min_length=1, max_length=200)] | None = None
    confirm: Fields = []
    leave_for_searcher: Fields = []


class DraftConfirm(BaseModel):
    confirm_duplicate: StrictBool = False


class DraftApply(BaseModel):
    expected_status: Annotated[Text, Field(min_length=1, max_length=40)]
    lock_version: Annotated[int, Field(ge=0)]


class DraftDismiss(BaseModel):
    reason: Reason


class DraftCount(BaseModel):
    count: int


class InboundMail(BaseModel):
    event_id: Annotated[Text, Field(min_length=1, max_length=200)]
    recipient: Annotated[Text, Field(min_length=3, max_length=320)]
    raw_mime: Annotated[Text, Field(min_length=1)]


class ResendMail(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    email_id: Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,100}$")]
    to: list[str] = []
    received_for: list[str] = []
    sender: str = Field("", alias="from")
    subject: str = ""


class ResendKind(BaseModel):
    type: str


class ResendEvent(BaseModel):
    type: str
    data: ResendMail | None = None


class InboundReceipt(BaseModel):
    received: bool


class ClaudeField(BaseModel):
    value: str | None
    document: int
    page: int | None
    quote: str | None
    sure: bool


class ClaudeNames(BaseModel):
    names: list[str]
    document: int
    page: int | None
    quote: str | None
    sure: bool


class ClaudeInstruction(BaseModel):
    text: str
    document: int
    page: int | None
    quote: str | None
    stages: list[Literal["search", "typing", "qc"]]


class ClaudeReading(BaseModel):
    client_file_number: ClaudeField
    product: ClaudeField
    tier: ClaudeField
    property_street: ClaudeField
    property_city: ClaudeField
    property_state: ClaudeField
    property_zip: ClaudeField
    county: ClaudeField
    buyers: ClaudeNames
    sellers: ClaudeNames
    parcel_number: ClaudeField
    legal_description: ClaudeField
    lender: ClaudeField
    former_names: list[str]
    instructions: list[ClaudeInstruction]


class ClaudeMail(BaseModel):
    kind: DraftKind
    orders: list[ClaudeReading]
