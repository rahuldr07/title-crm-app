from collections.abc import Collection, Sequence
from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request
from titlecrm.core.refusal import Refusal, RefusalKind

SHOWN = 5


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
    account: UUID, member: UUID | None, subjects: Collection[UUID]
) -> Refusal | None:
    own = own_request(account, subjects)
    if own is None and member is not None:
        own = own_request(member, subjects)
    return own


def check_nonempty(count: int) -> Refusal | None:
    if count == 0:
        return Refusal(
            RefusalKind.CONFLICT,
            "payroll.run_empty",
            "Nobody is on the payroll this month: set a salary for at least one person.",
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
