from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, StringConstraints, model_validator

from titlecrm.core.schemas import Text
from titlecrm.modules.assignment.rules import OnChange, RuleKind

FILLED = r"^[^\x00]*[^\s\x00][^\x00]*$"
Name = Annotated[
    Text,
    StringConstraints(strip_whitespace=True),
    Field(min_length=1, max_length=120, pattern=FILLED),
]
LevelName = Annotated[
    Text,
    StringConstraints(strip_whitespace=True),
    Field(min_length=1, max_length=80, pattern=FILLED),
]
Note = Annotated[Text, Field(max_length=500)]
State = Annotated[Text, Field(pattern=r"^[A-Z]{2}$")]
Stage = Annotated[Text, Field(pattern=r"^(search|search_qc|typing|typing_qc|rts)$")]


class SettingsOut(BaseModel):
    enforce_availability: bool
    enforce_target: bool
    enforce_place: bool
    enforce_product: bool
    auto_place: bool
    on_change: OnChange


class SettingsUpdate(BaseModel):
    enforce_availability: StrictBool | None = None
    enforce_target: StrictBool | None = None
    enforce_place: StrictBool | None = None
    enforce_product: StrictBool | None = None
    auto_place: StrictBool | None = None
    on_change: OnChange | None = None


class BuiltinRuleOut(BaseModel):
    key: str
    name: str
    effect: str
    hard: bool
    locked: bool
    enabled: bool


class CustomRuleOut(BaseModel):
    id: UUID
    name: str
    kind: RuleKind
    enabled: bool
    position: int
    stage: str | None
    client_id: UUID | None
    product_id: UUID | None
    county_id: UUID | None
    state: str | None
    person_ids: list[UUID]


class RulesOut(BaseModel):
    builtin: list[BuiltinRuleOut]
    custom: list[CustomRuleOut]


class RuleCreate(BaseModel):
    name: Name
    kind: RuleKind
    enabled: StrictBool = True
    stage: Stage | None = None
    client_id: UUID | None = None
    product_id: UUID | None = None
    county_id: UUID | None = None
    state: State | None = None
    person_ids: Annotated[list[UUID], Field(max_length=200)] = []

    @model_validator(mode="after")
    def complete(self) -> Self:
        scoped = any((self.stage, self.client_id, self.product_id, self.county_id, self.state))
        if self.kind is not RuleKind.PREFER and not scoped:
            raise ValueError("choose at least a stage, client, product, county or state")
        if self.kind is not RuleKind.BLOCK and not self.person_ids:
            raise ValueError("name at least one person")
        return self


class RuleUpdate(BaseModel):
    name: Name | None = None
    enabled: StrictBool | None = None
    stage: Stage | None = None
    client_id: UUID | None = None
    product_id: UUID | None = None
    county_id: UUID | None = None
    state: State | None = None
    person_ids: Annotated[list[UUID], Field(max_length=200)] | None = None
    clear: Annotated[
        list[Annotated[Text, Field(pattern=r"^(stage|client_id|product_id|county_id|state)$")]],
        Field(max_length=5),
    ] = []


class RuleDraft(BaseModel):
    rule: RuleCreate | None = None
    rule_id: UUID | None = None
    change: RuleUpdate | None = None

    @model_validator(mode="after")
    def one_draft(self) -> Self:
        if (self.rule is None) == (self.rule_id is None) or (self.rule_id is None) != (
            self.change is None
        ):
            raise ValueError("send a new rule, or a rule_id with its change")
        return self


class RuleOrder(BaseModel):
    ids: Annotated[list[UUID], Field(max_length=500)]


class CountyPick(BaseModel):
    county_id: UUID


class LevelOut(BaseModel):
    id: UUID
    name: str
    note: str | None
    all_states: bool
    states: list[str]
    all_products: bool
    product_ids: list[UUID]
    county_ids: list[UUID]
    member_ids: list[UUID]


class LevelCreate(BaseModel):
    name: LevelName
    note: Note | None = None
    all_states: StrictBool = False
    states: Annotated[list[State], Field(max_length=60)] = []
    all_products: StrictBool = False
    product_ids: Annotated[list[UUID], Field(max_length=200)] = []
    county_ids: Annotated[list[UUID], Field(max_length=2000)] = []


class LevelUpdate(BaseModel):
    name: LevelName | None = None
    note: Note | None = None
    all_states: StrictBool | None = None
    states: Annotated[list[State], Field(max_length=60)] | None = None
    all_products: StrictBool | None = None
    product_ids: Annotated[list[UUID], Field(max_length=200)] | None = None
    county_ids: Annotated[list[UUID], Field(max_length=2000)] | None = None


class LevelMove(BaseModel):
    staff_member_id: UUID
    level_id: UUID | None = None


class LevelMoveOut(BaseModel):
    staff_member_id: UUID
    level_id: UUID | None


class LevelRemoved(BaseModel):
    id: UUID
    had_members: int
