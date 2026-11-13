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
Stage = Annotated[Text, Field(pattern=r"^(search|search_qc|typing|typing_qc|rts)$")]


class SettingsOut(BaseModel):
    enforce_availability: bool
    enforce_target: bool
    enforce_product: bool
    auto_place: bool
    on_change: OnChange


class SettingsUpdate(BaseModel):
    enforce_availability: StrictBool | None = None
    enforce_target: StrictBool | None = None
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
    stage: str | None
    client_id: UUID | None
    product_id: UUID | None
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
    person_ids: Annotated[list[UUID], Field(max_length=200)] = []

    @model_validator(mode="after")
    def complete(self) -> Self:
        if not any((self.stage, self.client_id, self.product_id)):
            raise ValueError("choose at least a stage, client or product")
        if self.kind is not RuleKind.BLOCK and not self.person_ids:
            raise ValueError("name at least one person")
        return self


class RuleUpdate(BaseModel):
    name: Name | None = None
    enabled: StrictBool | None = None
    stage: Stage | None = None
    client_id: UUID | None = None
    product_id: UUID | None = None
    person_ids: Annotated[list[UUID], Field(max_length=200)] | None = None
    clear: Annotated[
        list[Annotated[Text, Field(pattern=r"^(stage|client_id|product_id)$")]],
        Field(max_length=3),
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


class LevelOut(BaseModel):
    id: UUID
    name: str
    note: str | None
    all_products: bool
    product_ids: list[UUID]
    member_ids: list[UUID]


class LevelCreate(BaseModel):
    name: LevelName
    note: Note | None = None
    all_products: StrictBool = False
    product_ids: Annotated[list[UUID], Field(max_length=200)] = []


class LevelUpdate(BaseModel):
    name: LevelName | None = None
    note: Note | None = None
    all_products: StrictBool | None = None
    product_ids: Annotated[list[UUID], Field(max_length=200)] | None = None


class LevelMove(BaseModel):
    staff_member_id: UUID
    level_id: UUID | None = None


class LevelMoveOut(BaseModel):
    staff_member_id: UUID
    level_id: UUID | None


class LevelRemoved(BaseModel):
    id: UUID
    had_members: int
