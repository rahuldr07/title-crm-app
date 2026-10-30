import re
from datetime import UTC, date
from decimal import Decimal, InvalidOperation
from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    Field,
    PlainSerializer,
    PlainValidator,
    Strict,
    StringConstraints,
    WithJsonSchema,
    model_validator,
)


class ClientZone(StrEnum):
    NEW_YORK = "America/New_York"
    CHICAGO = "America/Chicago"
    DENVER = "America/Denver"
    PHOENIX = "America/Phoenix"
    LOS_ANGELES = "America/Los_Angeles"
    ANCHORAGE = "America/Anchorage"
    HONOLULU = "Pacific/Honolulu"


MONEY_PATTERN = r"^-?(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$"
CENT = Decimal("0.01")
LIMIT = Decimal(10) ** 12


def _money(value: object) -> Decimal:
    if isinstance(value, str) and re.fullmatch(MONEY_PATTERN, value):
        value = Decimal(value)
    if not isinstance(value, Decimal):
        raise ValueError("money is a string like 13945.90")
    try:
        exact = value == value.quantize(CENT)
    except InvalidOperation:
        exact = False
    if not exact or abs(value) >= LIMIT:
        raise ValueError("money has at most 12 digits before the point and 2 after")
    return value.copy_abs() if value.is_zero() else value


Money = Annotated[
    Decimal,
    PlainValidator(_money),
    PlainSerializer(lambda value: f"{value:.2f}", return_type=str),
    WithJsonSchema({"type": "string", "pattern": MONEY_PATTERN, "examples": ["13945.90"]}),
]


def _positive(value: Decimal) -> Decimal:
    if value <= 0:
        raise ValueError("must be more than zero")
    return value


def _non_negative(value: Decimal) -> Decimal:
    if value < 0:
        raise ValueError("cannot be negative")
    return value


PositiveMoney = Annotated[Money, AfterValidator(_positive)]
NonNegativeMoney = Annotated[Money, AfterValidator(_non_negative)]


Text = Annotated[str, StringConstraints(pattern=r"^[^\x00]*$")]


def not_bool(value: object) -> object:
    if isinstance(value, bool | str):
        raise ValueError("a whole number, not true, false or text")
    return value


NotBool = BeforeValidator(not_bool)


Instant = Annotated[AwareDatetime, Strict(), AfterValidator(lambda value: value.astimezone(UTC))]
Day = Annotated[date, Strict()]


DAY_PATTERN = r"^(19[0-9]{2}|2[01][0-9]{2}|2200)-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"


def _iso_day(value: object) -> object:
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("a date is a string like 2026-10-02")
    if not re.fullmatch(DAY_PATTERN, value):
        raise ValueError("a date between the years 1900 and 2200")
    return value


IsoDay = Annotated[
    date,
    BeforeValidator(_iso_day),
    WithJsonSchema(
        {"type": "string", "format": "date", "pattern": DAY_PATTERN, "examples": ["2026-10-02"]}
    ),
]
MonthKey = Annotated[
    str, StringConstraints(pattern=r"^(19[0-9]{2}|2[01][0-9]{2}|2200)-(0[1-9]|1[0-2])$")
]


class Page(BaseModel):
    before_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 200

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_at is None) != (self.before_id is None):
            raise ValueError("send before_at and before_id together, or neither")
        return self

    @property
    def cursor(self) -> tuple[object, object] | None:
        return None if self.before_at is None else (self.before_at, self.before_id)


class ProblemOut(BaseModel):
    type: str
    title: str
    status: int
    detail: str
    instance: str
    code: str
    request_id: str | None
    fields: dict[str, str]
    confirm: list[str]
