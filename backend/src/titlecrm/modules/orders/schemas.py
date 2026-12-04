from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StrictBool,
    StringConstraints,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema, WithJsonSchema

from titlecrm.core.schemas import (
    Day,
    Instant,
    IsoDay,
    Money,
    NonNegativeMoney,
    NotBool,
    Page,
    Text,
)
from titlecrm.modules.assignment import Away
from titlecrm.modules.company import WaitingOn
from titlecrm.modules.orders.rules import (
    ChargeKind,
    DeskState,
    EventKind,
    PaidHow,
    Stage,
    StageStatus,
    Standing,
    Tier,
)
from titlecrm.modules.sla import SlaStanding

Code = Annotated[Text, Field(min_length=1, max_length=40)]
Line = Annotated[Text, Field(min_length=1, max_length=200)]
Reason = Annotated[Text, Field(max_length=500)]
Note = Annotated[Text, Field(max_length=2000)]
Version = Annotated[int, Field(ge=0)]
Name = Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Names = Annotated[list[Name], Field(max_length=20)]
Parcel = Annotated[Text, Field(min_length=1, max_length=60)]


class OrderCreate(BaseModel):
    client_id: UUID
    product_id: UUID
    tier: Tier = Tier.STANDARD
    county_id: UUID | None = None
    client_file_number: Annotated[Text, Field(min_length=1, max_length=60)] | None = None
    property_street: Line
    property_city: Line
    property_state: Annotated[Text, Field(pattern=r"^[A-Z]{2}$")]
    property_zip: Annotated[Text, Field(pattern=r"^[0-9]{5}(-[0-9]{4})?$")] | None = None
    received_at: AwareDatetime | None = None
    parcel_number: Parcel | None = None
    effective_on: IsoDay | None = None
    instructions: Note | None = None
    buyers: Names = []
    sellers: Names = []


class Seen(BaseModel):
    expected_status: Code
    lock_version: Version


class OrderChange(Seen):
    client_file_number: Annotated[Text, Field(min_length=1, max_length=60)] | None = None
    property_street: Line | None = None
    property_city: Line | None = None
    property_state: Annotated[Text, Field(pattern=r"^[A-Z]{2}$")] | None = None
    property_zip: Annotated[Text, Field(pattern=r"^[0-9]{5}(-[0-9]{4})?$")] | None = None
    parcel_number: Parcel | None = None
    effective_on: IsoDay | None = None
    instructions: Note | None = None
    buyers: Names | None = None
    sellers: Names | None = None


Score = Annotated[int, Field(ge=1, le=5), NotBool]


class MoveRating(BaseModel):
    score: Score
    note: Note | None = None


class OrderMove(Seen):
    to: Code
    reason: Reason | None = None
    note: Note | None = None
    delivery_method: Literal["email", "qualia", "titleflow"] | None = None
    waiting_on: WaitingOn | None = None
    rating: MoveRating | None = None


class OrderCancel(Seen):
    reason: Reason
    note: Note | None = None


class OrderReopen(Seen):
    reason: Reason
    to: Code | None = None
    note: Note | None = None


class OrderFilter(BaseModel):
    status: Code | None = None
    client_id: UUID | None = None
    q: Annotated[Text, Field(min_length=2, max_length=100)] | None = None
    before_received_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50
    waiting: bool | None = None
    mine: Literal["now", "later", "finished"] | None = None

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_received_at is None) != (self.before_id is None):
            raise ValueError("send before_received_at and before_id together, or neither")
        return self


class StageOut(BaseModel):
    stage: Stage
    status: StageStatus
    started_at: Instant | None
    working_since: Instant | None
    finished_at: Instant | None
    finished_by_id: UUID | None
    finished_by_name: str | None = None
    checkpoint_at: Instant | None
    assignee_id: UUID | None
    assignee_name: str | None = None
    planned_on: Day | None
    placed_by_id: UUID | None
    placed_by_name: str | None = None
    placed_at: Instant | None
    placement_source: str | None
    placement_reason: str | None
    override_reason: str | None
    overridden: list[str]
    placement_trace: list[dict[str, Any]]


class EventOut(BaseModel):
    id: UUID
    kind: EventKind
    from_status_code: str | None
    to_status_code: str | None
    reason: str | None
    note: str | None
    data: dict[str, Any]
    actor_id: UUID | None
    actor_name: str | None = None
    occurred_at: Instant


class ActivityOut(BaseModel):
    id: UUID
    kind: str
    from_status_code: str | None
    to_status_code: str | None
    reason: str | None
    note: str | None
    data: dict[str, Any]
    actor_id: UUID | None
    actor_name: str | None
    occurred_at: Instant


class WaitOut(BaseModel):
    status: str
    from_status: str
    waiting_on: WaitingOn | None
    reason: str | None
    started_at: Instant
    set_by_id: UUID | None
    set_by_name: str | None


class OrderOut(BaseModel):
    id: UUID
    number: str
    client_id: UUID
    client_code: str
    client_name: str
    product_id: UUID
    product_code: str
    product_name: str
    client_file_number: str | None
    tier: Tier
    status: str
    resume_status: str | None
    standing: Standing
    sla_standing: SlaStanding | None
    property_street: str
    property_city: str
    property_state: str
    property_zip: str | None
    county_id: UUID | None
    received_at: Instant
    promise_hours: int
    turnaround_hours: int
    due_at: Instant
    paused_at: Instant | None
    delivered_at: Instant | None
    delivery_method: str | None
    parcel_number: str | None
    effective_on: Day | None
    instructions: str | None
    rate_card_id: UUID | None
    fee: Money | None
    fee_breakdown: dict[str, Any] | None
    cancelled_at: Instant | None
    cancelled_by_id: UUID | None
    cancel_reason: str | None
    cancel_note: str | None
    reopened_at: Instant | None
    reopened_by_id: UUID | None
    reopen_reason: str | None
    reopen_note: str | None
    lock_version: int
    give_out_pending: bool
    stages: list[StageOut]
    waiting: WaitOut | None = None
    holder_id: UUID | None = None
    holder_name: str | None = None
    holder_state: DeskState | None = None
    sent_back: bool = False
    charge_count: int = 0


class NoteCreate(BaseModel):
    body: Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    visibility: Literal["internal", "client_visible"] = "internal"


class NoteOut(NoteCreate):
    id: UUID
    author_id: UUID
    author_name: str | None = None
    created_at: Instant


ChargeAmount = Annotated[
    NonNegativeMoney,
    WithJsonSchema({"type": "string", "pattern": r"^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$"}),
]


class CostCreate(BaseModel):
    description: Name
    amount: ChargeAmount
    billable: StrictBool = True
    kind: ChargeKind = ChargeKind.OTHER
    payee: Name | None = None
    paid_how: PaidHow | None = None
    has_receipt: StrictBool = False


class CostOut(BaseModel):
    id: UUID
    description: str
    amount: ChargeAmount
    billable: bool
    kind: ChargeKind
    payee: str | None
    paid_how: PaidHow | None
    has_receipt: bool
    recorded_by_id: UUID | None
    recorded_by_name: str | None = None
    created_at: Instant


class TargetOut(BaseModel):
    code: str
    kind: Literal["main", "exception", "terminal"]
    needs_reason: bool
    needs_rating: bool


class ViewerOut(BaseModel):
    targets: list[TargetOut]
    may_start: bool
    may_note: bool
    may_rate: bool
    may_add_charge: bool
    refusals: dict[str, str]


class OrderView(StrEnum):
    OPEN = "open"
    LATE = "late"
    DUE_SOON = "due_soon"
    WAITING = "waiting"
    NOBODY = "nobody"
    DELIVERED = "delivered"
    ALL = "all"
    MINE_NOW = "mine_now"
    TO_CHECK = "to_check"
    COMING = "coming"
    FINISHED = "finished"


class OrderSort(StrEnum):
    DUE = "due"
    RECEIVED = "received"
    PROPERTY = "property"
    CLIENT = "client"
    STAGE = "stage"
    HOLDER = "holder"
    DELIVERED_AT = "delivered_at"


class SortDir(StrEnum):
    ASC = "asc"
    DESC = "desc"


class DueWindow(StrEnum):
    LATE = "late"
    TODAY = "today"
    LATER = "later"
    PAUSED = "paused"


class OrderSignal(StrEnum):
    NOTE = "note"
    CHARGE = "charge"


HOLDER_PATTERN = r"^(me|nobody|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$"


class OrderQuery(BaseModel):
    view: OrderView = OrderView.ALL
    q: Annotated[Text, Field(min_length=2, max_length=100)] | None = None
    stage: Annotated[list[Code], Field(max_length=40)] = []
    due: Annotated[list[DueWindow], Field(max_length=4)] = []
    with_: Annotated[
        list[Annotated[str, Field(pattern=HOLDER_PATTERN)]], Field(alias="with", max_length=100)
    ] = []
    client: Annotated[list[UUID], Field(max_length=100)] = []
    product: Annotated[list[UUID], Field(max_length=100)] = []
    tier: Annotated[list[Tier], Field(max_length=3)] = []
    county: Annotated[list[UUID], Field(max_length=100)] = []
    state: Annotated[list[Annotated[Text, Field(pattern=r"^[A-Z]{2}$")]], Field(max_length=60)] = []
    signal: Annotated[list[OrderSignal], Field(max_length=2)] = []
    sort: OrderSort = OrderSort.DUE
    dir: SortDir = SortDir.ASC

    model_config = ConfigDict(populate_by_name=True)


class OrderListQuery(OrderQuery):
    limit: Annotated[int, Field(ge=1, le=100)] = 25
    offset: Annotated[int, Field(ge=0, le=1_000_000)] | None = None
    after: Annotated[Text, Field(min_length=1, max_length=500)] | None = None
    counts: bool = True

    @model_validator(mode="after")
    def one_way_to_page(self) -> Self:
        if self.offset is not None and self.after is not None:
            raise ValueError("send offset or after, not both")
        return self


class OrderCounts(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    view: dict[str, int]
    stage: dict[str, int]
    due: dict[str, int]
    with_: dict[str, int] = Field(alias="with")
    client: dict[str, int]
    product: dict[str, int]
    tier: dict[str, int]
    county: dict[str, int]
    state: dict[str, int]
    signal: dict[str, int]


class OrderList(BaseModel):
    rows: list[OrderOut]
    total: int
    counts: OrderCounts | None
    next: str | None


class OrderRef(BaseModel):
    id: UUID
    number: str


class OrderNeighbours(BaseModel):
    prev: OrderRef | None
    next: OrderRef | None
    position: int | None
    total: int


FULL_BPS = 10000


class BudgetRiskQuery(BaseModel):
    product_id: UUID | None = None
    buffer_bps: Annotated[int, Field(ge=0, le=5000)] | None = None
    search_bps: Annotated[int, Field(ge=0, le=10000)] | None = None
    search_qc_bps: Annotated[int, Field(ge=0, le=10000)] | None = None
    typing_bps: Annotated[int, Field(ge=0, le=10000)] | None = None
    typing_qc_bps: Annotated[int, Field(ge=0, le=10000)] | None = None
    rts_bps: Annotated[int, Field(ge=0, le=10000)] | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 100

    @model_validator(mode="after")
    def whole_split(self) -> Self:
        given = [
            v
            for v in (
                self.search_bps,
                self.search_qc_bps,
                self.typing_bps,
                self.typing_qc_bps,
                self.rts_bps,
            )
            if v is not None
        ]
        if given and len(given) != len(Stage):
            raise ValueError("send all five shares, or none")
        if given and sum(given) != FULL_BPS:
            raise ValueError("the five shares add up to 10000")
        if self.product_id is not None and not given:
            raise ValueError("product_id names the product the proposed shares are for")
        return self


class BudgetRisk(BaseModel):
    order_id: UUID
    number: str
    client_id: UUID
    client_code: str
    client_name: str
    product_code: str
    stage: Stage
    status: str
    due_at: Instant
    in_stage_hours: float
    budget_hours: float
    checkpoint_hours: float
    elapsed_hours: float
    turnaround_hours: int
    behind: bool
    doomed: bool
    needs_hours: float
    remaining_hours: float
    short_hours: float


class BudgetRisks(BaseModel):
    rows: list[BudgetRisk]
    total: int


class OrderDetail(OrderOut):
    events: list[EventOut]
    buyers: list[str]
    sellers: list[str]
    notes: list[NoteOut]
    costs: list[CostOut]
    activity: list[ActivityOut] = []
    viewer: ViewerOut | None = None


class RatingStage(StrEnum):
    SEARCH = "search"
    TYPING = "typing"


class RatingCreate(BaseModel):
    stage: RatingStage
    score: Score | SkipJsonSchema[None] = None
    accuracy: Score | SkipJsonSchema[None] = None
    completeness: Score | SkipJsonSchema[None] = None
    format: Score | SkipJsonSchema[None] = None
    note: Note | None = None

    @model_validator(mode="after")
    def one_way(self) -> Self:
        missing = {value is None for value in (self.accuracy, self.completeness, self.format)}
        if missing == {self.score is not None}:
            return self
        raise ValueError("Send one score, or all three criteria.")


class RatingRevisionOut(BaseModel):
    revision: int
    rater_id: UUID
    rater_name: str | None = None
    accuracy: int
    completeness: int
    format: int
    score: int
    overall: Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str)]
    defect: bool
    note: str | None
    rated_at: Instant


class RatingOut(BaseModel):
    id: UUID
    order_id: UUID
    stage: RatingStage
    rated_id: UUID
    rated_name: str | None = None
    rater_id: UUID
    rater_name: str | None = None
    accuracy: int
    completeness: int
    format: int
    score: int
    overall: Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str)]
    defect: bool
    lowest_criterion: str | None
    note: str | None
    rated_at: Instant
    revision: int
    revisions: list[RatingRevisionOut]


class QualitySettingsOut(BaseModel):
    rating_required: bool
    defect_threshold: int


class QualitySettingsUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for name in ("rating_required", "defect_threshold"):
                if name in data and data[name] is None:
                    raise ValueError(f"{name} cannot be cleared")
        return data

    rating_required: StrictBool | SkipJsonSchema[None] = None
    defect_threshold: Annotated[int, Field(ge=1, le=4), NotBool] | SkipJsonSchema[None] = None


class QualityRange(BaseModel):
    since: IsoDay | None = None
    until: IsoDay | None = None
    stage: RatingStage | None = None


class PersonRange(QualityRange):
    person_id: UUID | None = None


class EntryPage(PersonRange, Page):
    pass


Percent = Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str)]


class QualityFigures(BaseModel):
    count: int
    accuracy: Percent | None
    completeness: Percent | None
    format: Percent | None
    overall: Percent | None
    score: Percent | None
    defects: int
    defect_rate: Percent | None


class PersonQuality(QualityFigures):
    person_id: UUID


class DepartmentQuality(QualityFigures):
    department: RatingStage


class ClientQuality(QualityFigures):
    client_id: UUID


class RatingEntry(BaseModel):
    id: UUID
    order_id: UUID
    order_number: str
    client_id: UUID
    stage: RatingStage
    rated_id: UUID
    rater_id: UUID
    accuracy: int
    completeness: int
    format: int
    score: int
    overall: Percent
    defect: bool
    lowest_criterion: str | None
    note: str | None
    rated_at: Instant


class StageAssign(BaseModel):
    staff_member_id: UUID
    expected_assignee_id: UUID | None = None
    planned_on: IsoDay | None = None
    confirm: Annotated[list[Annotated[Text, Field(max_length=60)]], Field(max_length=10)] = []
    override_reason: Reason | None = None


class StageUnassign(BaseModel):
    expected_assignee_id: UUID | None = None


class AssignAll(BaseModel):
    confirm: Annotated[list[Annotated[Text, Field(max_length=60)]], Field(max_length=10)] = []
    override_reason: Reason | None = None


class AssignAllPick(BaseModel):
    stage: Stage
    staff_member_id: UUID
    account_id: UUID
    name: str
    day: Day
    load: int
    target: int
    over_target: bool
    reason: str
    trace: list[dict[str, Any]]


class AssignAllLeft(BaseModel):
    stage: Stage
    cause: str
    detail: str
    trace: list[dict[str, Any]]


class AssignAllPreview(BaseModel):
    day: Day
    picks: list[AssignAllPick]
    left: list[AssignAllLeft]
    over_target: bool


class AssignAllOut(AssignAllPreview):
    order: OrderOut


class RuleEffect(BaseModel):
    order_id: UUID
    number: str
    stage: Stage
    outcome: str
    from_id: UUID | None
    to_id: UUID | None
    to_name: str | None
    because: list[str]


class RulePreview(BaseModel):
    day: Day
    would_place: int
    stale: int
    would_wait: int
    effects: list[RuleEffect]


class ExceptionStage(BaseModel):
    order_id: UUID
    number: str
    client_id: UUID
    stage: Stage
    detail: str
    rule: str
    received_at: Instant
    due_at: Instant
    checkpoint_at: Instant | None
    trace: list[dict[str, Any]]


class ExceptionGroup(BaseModel):
    cause: str
    title: str
    advice: str
    count: int
    stages: list[ExceptionStage]


class ExceptionsOut(BaseModel):
    day: Day
    total: int
    ready: int
    groups: list[ExceptionGroup]


class CapacityRow(BaseModel):
    staff_member_id: UUID
    account_id: UUID
    name: str
    departments: list[str]
    target: int
    load: int
    room: int
    available: bool
    away: Away | None


class CapacityOut(BaseModel):
    day: Day
    people: list[CapacityRow]


class WorkItem(BaseModel):
    order_id: UUID
    number: str
    stage: Stage
    status: StageStatus
    planned_on: Day
    checkpoint_at: Instant | None
    due_at: Instant
    order_status: str
    placement_source: str | None


class MyWorkOut(BaseModel):
    day: Day
    staff_member_id: UUID | None
    target: int | None
    load: int
    items: list[WorkItem]


class WorkFilter(BaseModel):
    day: IsoDay | None = None
    staff_member_id: UUID | None = None


class DayFilter(BaseModel):
    day: IsoDay | None = None


class ReplaceOut(BaseModel):
    placed: int
    replaced: int
    cleared: int
    kept: int
    carried: int


GiveOutIds = Annotated[list[UUID], Field(max_length=200)]


class GiveOutPreview(BaseModel):
    order_ids: GiveOutIds | None = None


class GiveOut(BaseModel):
    order_ids: Annotated[GiveOutIds, Field(min_length=1)]


class PlacementStep(BaseModel):
    rule: str
    left: int
    note: str


class GiveOutStage(BaseModel):
    stage: Stage
    checkpoint_at: Instant
    department_name: str | None
    person_id: UUID | None
    person_name: str | None
    level_name: str | None
    load: int | None
    target: int | None
    day: Day | None
    reason: str | None
    cause: str | None
    advice: str | None
    trace: list[PlacementStep]


class GiveOutOrder(BaseModel):
    order_id: UUID
    number: str
    client_name: str
    product_name: str
    tier: Tier
    due_at: Instant
    stages: list[GiveOutStage]


class GiveOutOut(BaseModel):
    orders: list[GiveOutOrder]
    skipped: list[str]


class WaitingOrder(BaseModel):
    order_id: UUID
    number: str
    client_name: str
    product_name: str
    tier: Tier
    received_at: Instant
    due_at: Instant
    address: str


class WaitingOut(BaseModel):
    orders: list[WaitingOrder]
    total: int


class GivenFilter(BaseModel):
    day: IsoDay | None = None
    person: UUID | None = None


class GivenRow(BaseModel):
    order_id: UUID
    number: str
    client_name: str
    product_name: str
    tier: Tier
    due_at: Instant
    stage: Stage
    department_id: UUID
    department_name: str
    department_order: int
    person_id: UUID
    person_name: str
    level_name: str | None
    source: str
    placed_by_name: str | None
    placed_at: Instant
    reason: str | None
    trace: list[PlacementStep]


class GivenPerson(BaseModel):
    person_id: UUID
    staff_member_id: UUID | None
    person_name: str
    level_name: str | None
    count: int
    load: int
    target: int | None


class GivenOut(BaseModel):
    day: Day
    rows: list[GivenRow]
    people: list[GivenPerson]


class PreviewAssignee(BaseModel):
    stage: Stage
    placed: bool
    account_id: UUID | None
    name: str | None
    day: Day | None
    reason: str | None
    cause: str | None
    detail: str | None
    trace: list[dict[str, Any]]


class PreviewLink(BaseModel):
    kind: str
    url: str | None
    health: str
    last_checked_at: Instant | None


class PreviewCounty(BaseModel):
    county_id: UUID
    state: str
    name: str
    exists: bool
    links: list[PreviewLink]
    failing: int
    healthy: bool


class PreviewFee(BaseModel):
    fee: Money
    breakdown: dict[str, Any]


class OrderPreview(BaseModel):
    received_at: Instant
    tier: Tier
    promise_hours: int
    turnaround_hours: int
    due_at: Instant
    due_client: AwareDatetime
    client_zone: str
    due_staff: AwareDatetime
    staff_zone: str
    pricing: PreviewFee | None
    checkpoints: dict[str, Instant]
    assignees: list[PreviewAssignee]
    first_assignee: PreviewAssignee | None
    county: PreviewCounty | None


class DeskFilter(BaseModel):
    department_id: UUID | None = None


class DeskDepartmentOut(BaseModel):
    id: UUID
    name: str


class DeskWorkOut(BaseModel):
    order_id: UUID
    number: str
    address: str
    stage: Stage
    since: Instant
    checkpoint_at: Instant | None


class DeskPersonOut(BaseModel):
    account_id: UUID
    name: str
    department_ids: list[UUID]
    state: DeskState
    working: DeskWorkOut | None
    last_action_at: Instant | None
    last_action: str | None
    to_do: int
    behind: int
    finished_today: int


class DeskOut(BaseModel):
    as_of: Instant
    departments: list[DeskDepartmentOut]
    people: list[DeskPersonOut]


class TimeRange(BaseModel):
    since: IsoDay | None = None
    until: IsoDay | None = None
    person_id: UUID | None = None


class TimeWorked(BaseModel):
    person_id: UUID
    stage: Stage
    seconds: int
    spans: int
    orders: int
