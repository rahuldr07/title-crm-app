from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

from titlecrm.core.schemas import NotBool, Text
from titlecrm.modules.sla.rules import ClockMode, SlaStanding


def _not_bool(value: Any) -> Any:
    if isinstance(value, bool):
        raise ValueError("a whole number, not true or false")
    return value


Clock24 = Annotated[Text, Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")]
Bps = Annotated[int, Field(ge=0, le=10000), NotBool]
Weekday = Annotated[int, Field(ge=1, le=7), NotBool]
TierName = Literal["standard", "priority", "rush"]


class PromiseRuleCreate(BaseModel):
    client_id: UUID | None = None
    product_id: UUID | None = None
    promise_hours: Annotated[int, Field(ge=1, le=720), NotBool]


class PromiseRuleUpdate(BaseModel):
    promise_hours: Annotated[int, Field(ge=1, le=720), NotBool]


class PromiseRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    client_id: UUID | None
    product_id: UUID | None
    promise_hours: int


class PromiseRuleFilter(BaseModel):
    client_id: UUID | None = None
    product_id: UUID | None = None


class PromiseLookup(BaseModel):
    client_id: UUID
    product_id: UUID


class SharesIn(BaseModel):
    search: Bps
    search_qc: Bps
    typing: Bps
    typing_qc: Bps
    rts: Bps


class SharesOut(SharesIn):
    pass


class SlaSettingsUpdate(BaseModel):
    clock_mode: ClockMode | None = None
    business_start: Clock24 | None = None
    business_end: Clock24 | None = None
    business_weekdays: Annotated[list[Weekday], Field(min_length=1, max_length=7)] | None = None
    buffer_bps: Annotated[int, Field(ge=0, le=5000), BeforeValidator(_not_bool)] | None = None
    at_risk_bps: Annotated[int, Field(ge=1, le=10000), BeforeValidator(_not_bool)] | None = None
    on_time_target_bps: Annotated[int, Field(ge=1, le=10000), BeforeValidator(_not_bool)] | None = (
        None
    )
    shares: SharesIn | None = None


class SlaSettingsOut(BaseModel):
    clock_mode: ClockMode
    business_start: Clock24
    business_end: Clock24
    business_weekdays: list[int]
    buffer_bps: int
    at_risk_bps: int
    on_time_target_bps: int
    shares: SharesOut
    zone: str


class SplitSet(BaseModel):
    product_id: UUID | None = None
    tier: TierName | None = None
    shares: SharesIn

    @model_validator(mode="after")
    def scoped(self) -> Self:
        if self.product_id is None and self.tier is None:
            raise ValueError("a split needs a product, a tier or both")
        return self


class SplitOut(BaseModel):
    id: UUID
    product_id: UUID | None
    tier: TierName | None
    shares: SharesOut


class StandingOut(BaseModel):
    standing: SlaStanding
