from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from titlecrm.core.schemas import Instant, Money, Text


class SearchFilter(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    q: Annotated[Text, Field(min_length=1, max_length=200)]
    rest: Annotated[Text, Field(max_length=200)] | None = None
    rush: bool = False
    due: Literal["late", "today", "tomorrow"] | None = None
    received: Literal["yesterday", "mon", "tue", "wed", "thu", "fri", "sat", "sun"] | None = None
    with_: Literal["me", "nobody"] | None = Field(default=None, alias="with")
    holder: Annotated[Text, Field(max_length=60)] | None = None
    stage: Annotated[list[Text], Field(max_length=10)] = []


class WhyOut(BaseModel):
    field: str
    value: str


class OrderHitOut(BaseModel):
    id: UUID
    number: str
    street: str
    city: str
    state: str
    client_name: str
    status_code: str
    holder_name: str | None
    due_at: Instant
    delivered_at: Instant | None
    tier: str
    standing: str | None
    county_id: UUID | None
    strength: int
    why: list[WhyOut]


class PersonHitOut(BaseModel):
    id: UUID
    name: str
    departments: list[str]
    on_leave_today: bool | None
    account_id: UUID | None


class ClientHitOut(BaseModel):
    id: UUID
    name: str
    code: str
    active: bool


class ProspectHitOut(BaseModel):
    id: UUID
    company_name: str
    contact: str | None
    status: str


class CountyHitOut(BaseModel):
    id: UUID
    name: str
    state: str


class InvoiceHitOut(BaseModel):
    id: UUID
    number: str | None
    client_name: str
    period_month: str | None
    status: str
    total: Money


class OrderHitsOut(BaseModel):
    total: int
    hits: list[OrderHitOut]


class PersonHitsOut(BaseModel):
    total: int
    hits: list[PersonHitOut]


class ClientHitsOut(BaseModel):
    total: int
    hits: list[ClientHitOut]


class ProspectHitsOut(BaseModel):
    total: int
    hits: list[ProspectHitOut]


class CountyHitsOut(BaseModel):
    total: int
    hits: list[CountyHitOut]


class InvoiceHitsOut(BaseModel):
    total: int
    hits: list[InvoiceHitOut]


class SearchHolderOut(BaseModel):
    id: UUID
    name: str


class SearchCorrectionOut(BaseModel):
    typed: str
    read: str


class SearchOut(BaseModel):
    orders: OrderHitsOut | None
    people: PersonHitsOut | None
    clients: ClientHitsOut | None
    prospects: ProspectHitsOut | None
    counties: CountyHitsOut | None
    invoices: InvoiceHitsOut | None
    holder: SearchHolderOut | None
    corrected: list[SearchCorrectionOut]
