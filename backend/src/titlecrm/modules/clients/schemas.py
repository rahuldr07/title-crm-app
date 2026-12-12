from datetime import date
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictBool,
    WithJsonSchema,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema

from titlecrm.core.schemas import ClientZone, Instant, IsoDay, Money, NonNegativeMoney, Page, Text

ClientCode = Annotated[Text, Field(pattern=r"^[A-Z0-9]{2,8}$")]
ProductCode = Annotated[Text, Field(pattern=r"^[A-Z0-9_]{2,16}$")]
Name = Annotated[Text, Field(min_length=1, max_length=120)]
EMAIL_CHAR = r"[^@\x00-\x20\x7f-\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]"
EMAIL_PATTERN = rf"^{EMAIL_CHAR}+@{EMAIL_CHAR}+\.{EMAIL_CHAR}+$"
Email = Annotated[
    Text,
    Field(
        max_length=254,
        pattern=EMAIL_PATTERN,
    ),
    AfterValidator(str.lower),
]
Phone = Annotated[Text, Field(min_length=1, max_length=40)]


def _not_bool(value: Any) -> Any:
    if isinstance(value, bool):
        raise ValueError("a whole number, not true or false")
    return value


Divisor = Annotated[int, Field(ge=1, le=100), BeforeValidator(_not_bool)]
Hours = Annotated[int, Field(ge=1, le=720), BeforeValidator(_not_bool)]
TermsDays = Annotated[int, Field(ge=0, le=365), BeforeValidator(_not_bool)]


PRICE_CEILING = Decimal(10) ** 11


def _price(value: Decimal) -> Decimal:
    if value < 0:
        raise ValueError("a price is not negative")
    if value >= PRICE_CEILING:
        raise ValueError("a price is below 100000000000.00")
    return value


def _never_null(data: Any, *names: str) -> Any:
    if isinstance(data, dict):
        for name in names:
            if name in data and data[name] is None:
                raise ValueError(f"{name} cannot be cleared")
    return data


Price = Annotated[
    Money,
    AfterValidator(_price),
    WithJsonSchema(
        {
            "type": "string",
            "pattern": r"^(0|[1-9][0-9]{0,10})(\.[0-9]{1,2})?$",
            "examples": ["29.00"],
        }
    ),
]


DealValue = Annotated[
    NonNegativeMoney,
    WithJsonSchema(
        {
            "type": "string",
            "pattern": r"^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$",
            "examples": ["4800.00"],
        }
    ),
]


class ClientCreate(BaseModel):
    code: ClientCode
    name: Name
    invoices_every_order: StrictBool = False
    payment_terms_days: TermsDays = 30
    priority_divisor: Divisor | None = None
    rush_divisor: Divisor | None = None
    rush_minimum_hours: Hours | None = None
    timezone: ClientZone = ClientZone.NEW_YORK
    billing_email: Email | None = None
    phone: Phone | None = None
    deal_value: DealValue | None = None


class ClientUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return _never_null(
            data,
            "name",
            "invoices_every_order",
            "payment_terms_days",
            "timezone",
            "intake_automatic",
        )

    name: Name | SkipJsonSchema[None] = None
    invoices_every_order: StrictBool | SkipJsonSchema[None] = None
    payment_terms_days: TermsDays | SkipJsonSchema[None] = None
    priority_divisor: Divisor | None = None
    rush_divisor: Divisor | None = None
    rush_minimum_hours: Hours | None = None
    timezone: ClientZone | SkipJsonSchema[None] = None
    billing_email: Email | None = None
    phone: Phone | None = None
    deal_value: DealValue | None = None
    intake_automatic: StrictBool | SkipJsonSchema[None] = None


class ClientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    active: bool
    invoices_every_order: bool
    payment_terms_days: int
    priority_divisor: int | None
    rush_divisor: int | None
    rush_minimum_hours: int | None
    timezone: str
    billing_email: str | None
    phone: str | None
    deal_value: Money | None
    intake_automatic: bool


class ClientFilter(BaseModel):
    active: bool | None = None


class ProductCreate(BaseModel):
    code: ProductCode
    name: Name


class ProductUpdate(BaseModel):
    name: Name


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    active: bool


class ProductFilter(BaseModel):
    active: bool | None = None


class RateCardCreate(BaseModel):
    client_id: UUID | None = None
    product_id: UUID | None = None
    effective_from: IsoDay
    amount: Price
    priority_surcharge: Price | None = None
    rush_surcharge: Price | None = None


class RateCardUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return _never_null(data, "amount", "priority_surcharge", "rush_surcharge")

    amount: Price | SkipJsonSchema[None] = None
    priority_surcharge: Price | SkipJsonSchema[None] = None
    rush_surcharge: Price | SkipJsonSchema[None] = None


class RateCardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    client_id: UUID | None
    product_id: UUID | None
    effective_from: date
    amount: Money
    priority_surcharge: Money
    rush_surcharge: Money
    created_at: Instant


class RateCardFilter(Page):
    client_id: UUID | None = None
    product_id: UUID | None = None


class RateLookup(BaseModel):
    client_id: UUID
    product_id: UUID
    on: IsoDay


class RateOut(BaseModel):
    card: RateCardOut
    standard: Money
    priority: Money
    rush: Money
