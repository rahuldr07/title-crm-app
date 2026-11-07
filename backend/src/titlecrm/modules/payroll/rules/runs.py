from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request, own_work
from titlecrm.core.refusal import Refusal, RefusalKind

SHOWN = 5
MONTHS = 12
EXTRAS = Decimal(10) ** 11


class RunStatus(StrEnum):
    DRAFT = "draft"
    APPROVED = "approved"
    PUBLISHED = "published"


NEXT = {RunStatus.DRAFT: RunStatus.APPROVED, RunStatus.APPROVED: RunStatus.PUBLISHED}
VERB = {RunStatus.APPROVED: "approved", RunStatus.PUBLISHED: "published"}


def check_move(current: RunStatus, to: RunStatus) -> Refusal | None:
    if NEXT.get(current) is not to:
        needs = next((a for a, b in NEXT.items() if b is to), None)
        wanted = f"a {needs.value} run" if needs else "no run"
        return Refusal(
            RefusalKind.CONFLICT,
            "payroll.run_state",
            f"This run is {current.value}; only {wanted} can be {VERB.get(to, to.value)}.",
        )
    return None


def check_editable(current: RunStatus) -> Refusal | None:
    if current is RunStatus.DRAFT:
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "payroll.run_frozen",
        f"This run is {current.value}, so its figures are frozen.",
    )


def check_approver(
    account: UUID,
    member: UUID | None,
    subjects: Collection[UUID],
    workers: Collection[UUID] = (),
) -> Refusal | None:
    own = own_request(account, subjects)
    if own is None and member is not None:
        own = own_request(member, subjects)
    return own or own_work(account, workers)


def check_nonempty(count: int) -> Refusal | None:
    if count == 0:
        return Refusal(
            RefusalKind.CONFLICT,
            "payroll.run_empty",
            "Nobody is on the payroll this month: set a salary for at least one person.",
        )
    return None


def check_extras(held: Decimal, adding: Decimal) -> Refusal | None:
    if held + adding >= EXTRAS:
        return Refusal(
            RefusalKind.CONFLICT,
            "payroll.extras_too_large",
            "With this, the person's adjustments and claims for the month come to ten thousand"
            " crore rupees or more. Check the amount.",
        )
    return None


@dataclass(frozen=True, slots=True)
class DocumentState:
    staff_id: UUID
    name: str
    has_document: bool


def check_documents(slips: Sequence[DocumentState]) -> Refusal | None:
    missing = sorted(x.name for x in slips if not x.has_document)
    if missing:
        shown = ", ".join(missing[:SHOWN]) + (" and others" if len(missing) > SHOWN else "")
        return Refusal(
            RefusalKind.CONFLICT,
            "payroll.documents_pending",
            f"{len(missing)} payslip documents are still being prepared ({shown})."
            " Publish once they are ready.",
        )
    return None


def eligible(joined_on: date, left_on: date | None, annual_ctc: Decimal, month: date) -> bool:
    following = date(month.year + month.month // MONTHS, month.month % MONTHS + 1, 1)
    last = following - timedelta(days=1)
    return annual_ctc > 0 and joined_on <= last and (left_on is None or left_on >= month)


def check_month(month: date, today: date) -> Refusal | None:
    if month > today.replace(day=1):
        return Refusal(
            RefusalKind.INVALID,
            "payroll.month_future",
            "A pay run can be made for this month or an earlier one, not a month still to come.",
        )
    return None
