from datetime import date, datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, StringConstraints

from titlecrm.core.schemas import (
    Instant,
    IsoDay,
    Money,
    NonNegativeMoney,
    NotBool,
    Page,
    PositiveMoney,
    Text,
)
from titlecrm.modules.payroll.rules.claims import ClaimDecision, ClaimStatus

MonthKey = Annotated[Text, Field(pattern=r"^(19[0-9]{2}|2[01][0-9]{2}|2200)-(0[1-9]|1[0-2])$")]
Label = Annotated[Text, Field(min_length=1, max_length=80)]
Note = Annotated[Text, Field(min_length=1, max_length=300)]
RateKind = Annotated[Text, Field(min_length=1, max_length=60)]
StateName = Annotated[Text, Field(min_length=1, max_length=64)]
Bps = Annotated[int, Field(ge=0, le=10000), NotBool]
Whole = Annotated[int, Field(ge=0, le=100000), NotBool]
FinancialYear = Annotated[int, Field(ge=2000, le=2200), NotBool]
Quarter = Annotated[int, Field(ge=1, le=4), NotBool]
Version = Annotated[int, Field(ge=0, le=1_000_000), NotBool]


class RateOut(BaseModel):
    id: UUID
    kind: str
    state_name: str | None
    effective_on: date
    settings: dict[str, Any]
    source_note: str
    confirm_with_ca: bool
    confirmed_at: Instant | None
    in_force: bool


class RateCreate(BaseModel):
    kind: RateKind
    state_name: StateName | None = None
    effective_on: IsoDay
    settings: dict[str, Any]
    source_note: Note


class RateUpdate(BaseModel):
    settings: dict[str, Any] | None = None
    source_note: Note | None = None


class StructureOut(BaseModel):
    id: UUID
    staff_member_id: UUID | None
    effective_on: date
    basic_bps: int
    hra_bps_of_basic: int
    gratuity_bps_of_basic: int
    pf_on_full_basic: bool
    salary_credit_day: int


class StructureSet(BaseModel):
    staff_member_id: UUID | None = None
    effective_on: IsoDay
    basic_bps: Bps
    hra_bps_of_basic: Bps
    gratuity_bps_of_basic: Bps
    pf_on_full_basic: StrictBool
    salary_credit_day: Annotated[int, Field(ge=1, le=28), NotBool]


class SettingsOut(BaseModel):
    version: int
    state: str
    days_basis: str
    fixed_days: int
    overtime_base: str
    standard_day_minutes: int
    encash_leave: bool
    encashment_divisor: int


class SettingsUpdate(BaseModel):
    version: Version
    state: StateName
    days_basis: Annotated[Text, Field(pattern=r"^(calendar|fixed)$")]
    fixed_days: Annotated[int, Field(ge=20, le=31), NotBool]
    overtime_base: Annotated[Text, Field(pattern=r"^(gross|basic)$")]
    standard_day_minutes: Annotated[int, Field(ge=240, le=720), NotBool]
    encash_leave: StrictBool
    encashment_divisor: Annotated[int, Field(ge=20, le=31), NotBool]


class RateProposal(BaseModel):
    kind: RateKind
    state_name: StateName | None = None
    effective_on: IsoDay
    settings: dict[str, Any]


class StructureProposal(BaseModel):
    basic_bps: Bps
    hra_bps_of_basic: Bps
    gratuity_bps_of_basic: Bps
    pf_on_full_basic: StrictBool


class SettingsPreviewCreate(BaseModel):
    month: MonthKey | None = None
    settings: SettingsUpdate | None = None
    structure: StructureProposal | None = None
    rates: Annotated[list[RateProposal], Field(max_length=20)] = []


class DeclarationOut(BaseModel):
    staff_member_id: UUID
    financial_year: int
    amount: Money


class DeclarationSet(BaseModel):
    staff_member_id: UUID
    financial_year: FinancialYear
    amount: NonNegativeMoney


class DeclarationFilter(BaseModel):
    financial_year: FinancialYear | None = None


class RunCreate(BaseModel):
    month: MonthKey


class AdjustmentCreate(BaseModel):
    staff_member_id: UUID
    kind: Annotated[Text, Field(pattern=r"^(arrears|reimbursement|deduction)$")]
    label: Label
    amount: PositiveMoney


class AdjustmentOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    kind: str
    label: str
    amount: Money


class ClaimCreate(BaseModel):
    label: Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    amount: PositiveMoney


class ClaimDecisionCreate(BaseModel):
    decision: ClaimDecision
    note: Note | None = None


class ClaimFilter(Page):
    month: MonthKey | None = None
    status: ClaimStatus | None = None


class ClaimOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    staff_name: str
    month: str
    label: str
    amount: Money
    status: ClaimStatus
    filed_at: Instant
    decided_at: Instant | None
    decided_by_id: UUID | None
    decision_note: str | None
    can_decide: bool
    can_approve: bool


class TotalsOut(BaseModel):
    people: int
    gross: Money
    deductions: Money
    reimbursed: Money
    net: Money
    pf_employee: Money
    pf_employer: Money
    edli: Money
    pf_admin: Money
    esi_employee: Money
    esi_employer: Money
    professional_tax: Money
    tds: Money
    other_deductions: Money
    gratuity: Money
    lop_days: Money
    overtime: Money
    employer_cost: Money


class CheckOut(BaseModel):
    code: str
    staff_member_id: UUID
    name: str
    detail: str
    blocks_bank_file: bool


class RunOut(BaseModel):
    id: UUID
    month: str
    status: str
    approved_at: Instant | None
    approved_by_id: UUID | None
    published_at: Instant | None
    payslip_count: int
    documents_ready: int
    created_at: Instant


class SlipSummaryOut(BaseModel):
    staff_member_id: UUID
    name: str
    departments: list[str]
    payslip_id: UUID | None
    has_document: bool
    lop_days: Money
    gross: Money
    deductions: Money
    net: Money
    tds: Money
    warnings: list[str]


class RunDetailOut(BaseModel):
    run: RunOut
    live: bool
    totals: TotalsOut
    people: list[SlipSummaryOut]
    checks: list[CheckOut]
    adjustments: list[AdjustmentOut]


class LineOut(BaseModel):
    code: str
    label: str
    amount: Money


class YearToDateOut(BaseModel):
    gross: Money
    deductions: Money
    net: Money
    tds: Money
    months: int


class PayslipOut(BaseModel):
    payslip_id: UUID | None
    run_id: UUID
    staff_member_id: UUID
    name: str
    employee_code: str | None
    departments: list[str]
    month: str
    live: bool
    status: str
    days: dict[str, Any]
    earnings: list[LineOut]
    deductions: list[LineOut]
    reimbursements: list[LineOut]
    employer: list[LineOut]
    gross: Money
    total_deductions: Money
    reimbursed: Money
    net: Money
    net_in_words: str
    structure: dict[str, Any]
    statutory: dict[str, Any]
    inputs: dict[str, Any] | None
    year_to_date: YearToDateOut
    has_document: bool
    warnings: list[str]
    occurred_at: Instant | None


class MyPayslipOut(BaseModel):
    payslip_id: UUID
    month: str
    gross: Money
    deductions: Money
    net: Money
    published_at: Instant | None


class RegisterRowOut(BaseModel):
    staff_member_id: UUID
    name: str
    department: str
    lop_days: Money
    gross: Money
    pf: Money
    esi: Money
    pt: Money
    tds: Money
    other: Money
    net: Money


class RegisterOut(BaseModel):
    month: str
    rows: list[RegisterRowOut]
    totals: TotalsOut


class RemitOut(BaseModel):
    label: str
    amount: Money
    due_on: date | None


class CostOut(BaseModel):
    month: str
    lines: list[LineOut]
    total: Money
    net_pay: Money
    remit: list[RemitOut]


class ExportOut(BaseModel):
    kind: str
    period: str
    row_count: int
    total: Money | None
    checksum: str
    note: str | None
    missing: list[str]
    filename: str
    text: str


class Form138Filter(BaseModel):
    financial_year: FinancialYear
    quarter: Quarter


class Form138RowOut(BaseModel):
    name: str
    pan: str | None
    months: list[dict[str, Any]]
    gross: Money
    tds: Money


class Form138Out(BaseModel):
    form: str
    certificate: str
    section: str
    quarter: str
    financial_year: int
    rows: list[Form138RowOut]
    total_gross: Money
    total_tds: Money
    missing_pan: list[str]
    runs_included: list[str]


class MoneyEntry(BaseModel):
    label: Label
    amount: PositiveMoney


class SettlementCreate(BaseModel):
    staff_member_id: UUID
    last_working_on: IsoDay
    recoveries: Annotated[list[MoneyEntry], Field(max_length=20)] = []
    additions: Annotated[list[MoneyEntry], Field(max_length=20)] = []
    fixed_term: StrictBool = False


class SettlementOut(BaseModel):
    id: UUID | None
    staff_member_id: UUID
    name: str
    status: str
    last_working_on: date
    lines: list[LineOut]
    net: Money
    gratuity: dict[str, Any]
    leave: dict[str, Any]
    salary_in_run: bool
    approved_at: Instant | None
    paid_on: date | None
    created_at: Instant | None


class SettlementPay(BaseModel):
    paid_on: IsoDay


class PreviewPersonOut(BaseModel):
    staff_member_id: UUID
    name: str
    before_net: Money
    after_net: Money
    before_gross: Money
    after_gross: Money
    before_employer_cost: Money
    after_employer_cost: Money
    change: Money


class SettingsPreviewOut(BaseModel):
    month: str
    people: list[PreviewPersonOut]
    before: TotalsOut
    after: TotalsOut
    net_change: Money
    cost_change: Money


class RunFilter(BaseModel):
    status: Annotated[Text, Field(pattern=r"^(draft|approved|published)$")] | None = None


class StampOut(BaseModel):
    at: datetime
