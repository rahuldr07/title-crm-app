from datetime import date
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator
from pydantic.json_schema import SkipJsonSchema

from titlecrm.core.schemas import Instant, IsoDay, Money, NotBool, Page, Text
from titlecrm.modules.staff.models import EventKind, TaxRegime
from titlecrm.modules.staff.rules import EmploymentStatus, Origin, PayField

EMAIL = r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$"
PHONE = r"^\+[1-9][0-9]{7,14}$"
Name = Annotated[Text, Field(min_length=1, max_length=200)]
Email = Annotated[Text, Field(max_length=320, pattern=EMAIL)]
Phone = Annotated[Text, Field(pattern=PHONE)]
Note = Annotated[Text, Field(max_length=500)]
Code = Annotated[Text, Field(min_length=1, max_length=40)]
Target = Annotated[int, Field(ge=0, le=200), NotBool]
Reason = Annotated[Text, Field(min_length=1, max_length=500)]


def never_null(data: Any, *names: str) -> Any:
    if isinstance(data, dict):
        for name in names:
            if name in data and data[name] is None:
                raise ValueError(f"{name} cannot be cleared")
    return data


class StaffCreate(BaseModel):
    full_name: Name
    work_email: Email | None = None
    employee_code: Code | None = None
    phone_e164: Phone | None = None
    personal_email: Email | None = None
    address_note: Note | None = None
    emergency_contact_name: Name | None = None
    emergency_contact_relation: Annotated[Text, Field(max_length=60)] | None = None
    emergency_contact_phone_e164: Phone | None = None
    born_on: IsoDay | None = None
    joined_on: IsoDay
    daily_target_count: Target = 10
    department_ids: Annotated[list[UUID], Field(max_length=20)] = []


class StaffUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return never_null(data, "full_name", "joined_on", "daily_target_count", "department_ids")

    full_name: Name | SkipJsonSchema[None] = None
    work_email: Email | None = None
    employee_code: Code | None = None
    phone_e164: Phone | None = None
    personal_email: Email | None = None
    address_note: Note | None = None
    emergency_contact_name: Name | None = None
    emergency_contact_relation: Annotated[Text, Field(max_length=60)] | None = None
    emergency_contact_phone_e164: Phone | None = None
    born_on: IsoDay | None = None
    joined_on: IsoDay | SkipJsonSchema[None] = None
    daily_target_count: Target | SkipJsonSchema[None] = None
    department_ids: Annotated[list[UUID], Field(max_length=20)] | SkipJsonSchema[None] = None


class StaffFilter(Page):
    status: EmploymentStatus | None = None
    department_id: UUID | None = None
    q: Annotated[Text, Field(min_length=2, max_length=100)] | None = None
    include_left: bool = False


class StaffOut(BaseModel):
    id: UUID
    full_name: str
    work_email: str | None
    employee_code: str | None
    employment_status: EmploymentStatus
    origin: Origin
    account_id: UUID | None
    account_status: str | None
    role_id: UUID | None
    department_ids: list[UUID]
    phone_e164: str | None
    personal_email: str | None
    address_note: str | None
    emergency_contact_name: str | None
    emergency_contact_relation: str | None
    emergency_contact_phone_e164: str | None
    born_on: date | None
    joined_on: date
    left_on: date | None
    leaving_reason_note: str | None
    daily_target_count: int
    cleanup_requested_at: Instant | None
    cleanup_done_at: Instant | None
    created_at: Instant


class InviteStaffCreate(BaseModel):
    role_id: UUID | None = None


class StaffInvitedOut(BaseModel):
    staff: StaffOut
    expires_at: Instant


class RoleAssign(BaseModel):
    role_id: UUID


class LeaveCreate(BaseModel):
    left_on: IsoDay
    reason: Reason


class NoticeCreate(BaseModel):
    reason: Reason


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: EventKind
    actor_id: UUID | None
    data: dict[str, Any]
    occurred_at: Instant


class PayUpdate(BaseModel):
    pan: Annotated[Text, Field(max_length=20)] | None = None
    aadhaar: Annotated[Text, Field(max_length=20)] | None = None
    uan: Annotated[Text, Field(max_length=20)] | None = None
    esic_number: Annotated[Text, Field(max_length=24)] | None = None
    bank_account: Annotated[Text, Field(max_length=24)] | None = None
    bank_ifsc: Annotated[Text, Field(max_length=16)] | None = None
    bank_account_name: Name | None = None
    tax_regime: TaxRegime | SkipJsonSchema[None] = None
    annual_ctc: Money | SkipJsonSchema[None] = None
    ctc_effective_on: IsoDay | SkipJsonSchema[None] = None

    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return never_null(data, "tax_regime", "annual_ctc", "ctc_effective_on")


class PayOut(BaseModel):
    staff_member_id: UUID
    has: dict[PayField, bool]
    bank_ifsc: str | None
    bank_account_name: str | None
    tax_regime: TaxRegime
    annual_ctc: Money
    ctc_effective_on: date | None


class StepOut(BaseModel):
    key: str
    label: str
    why: str
    done: bool | None


class ChecklistOut(BaseModel):
    staff_member_id: UUID
    applies: bool
    done: int
    total: int
    steps: list[StepOut]


class CtcEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    annual_ctc: Money
    effective_on: date
    set_by_id: UUID | None
    set_at: Instant


class RevealCreate(BaseModel):
    field: PayField


class RevealOut(BaseModel):
    field: PayField
    value: str


class ImportCreate(BaseModel):
    csv: Annotated[Text, Field(min_length=1, max_length=250_000)]
    dry_run: StrictBool = False


class ImportRowOut(BaseModel):
    line: int
    ok: bool
    errors: list[str]


class ImportReportOut(BaseModel):
    dry_run: bool
    created: int
    errors: int
    header_errors: list[str]
    rows: list[ImportRowOut]
    staff_ids: list[UUID]


class DepartmentCreate(BaseModel):
    name: Annotated[Text, Field(min_length=1, max_length=80)]
    description: Annotated[Text, Field(max_length=300)] | None = None
    is_auto_assigned: StrictBool = False
    qc_of_department_id: UUID | None = None


class DepartmentUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return never_null(data, "name", "is_auto_assigned")

    name: Annotated[Text, Field(min_length=1, max_length=80)] | SkipJsonSchema[None] = None
    description: Annotated[Text, Field(max_length=300)] | None = None
    is_auto_assigned: StrictBool | SkipJsonSchema[None] = None
    qc_of_department_id: UUID | None = None


class DepartmentOut(BaseModel):
    id: UUID
    code: str
    name: str
    short_code: str | None
    pipeline_position: int | None
    qc_of_department_id: UUID | None
    is_auto_assigned: bool
    is_builtin: bool
    description: str | None
    people: int
