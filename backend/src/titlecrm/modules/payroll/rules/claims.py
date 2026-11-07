from collections.abc import Collection, Mapping
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request
from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.payroll.rules.runs import RunStatus

MONTHS = 12


class ClaimStatus(StrEnum):
    WAITING = "waiting"
    APPROVED = "approved"
    DECLINED = "declined"


class ClaimDecision(StrEnum):
    APPROVED = "approved"
    DECLINED = "declined"


@dataclass(frozen=True, slots=True)
class Settled:
    month: str
    left_on: date | None


def month_of(day: date) -> str:
    return f"{day.year:04d}-{day.month:02d}"


def following(month: str) -> str:
    year, number = int(month[:4]), int(month[5:7])
    year, number = (year + 1, 1) if number == MONTHS else (year, number + 1)
    return f"{year:04d}-{number:02d}"


def claim_month(today: date, runs: Mapping[str, RunStatus]) -> str:
    current = month_of(today)
    drafts = sorted(m for m, s in runs.items() if s is RunStatus.DRAFT and m <= current)
    if drafts:
        return drafts[0]
    while runs.get(current) in (RunStatus.APPROVED, RunStatus.PUBLISHED):
        current = following(current)
    return current


def check_decide(
    deciders: Collection[UUID],
    claimants: Collection[UUID],
    status: ClaimStatus,
    run: RunStatus | None,
    month: str,
) -> Refusal | None:
    for decider in deciders:
        own = own_request(decider, claimants)
        if own is not None:
            return own
    if status is not ClaimStatus.WAITING:
        return Refusal(
            RefusalKind.CONFLICT, "payroll.claim_decided", "That claim has already been decided."
        )
    if run in (RunStatus.APPROVED, RunStatus.PUBLISHED):
        return Refusal(
            RefusalKind.CONFLICT,
            "payroll.claim_month_closed",
            f"The {month} pay run is {run.value}, so its claims are settled."
            " File the claim again for the next month.",
        )
    return None


def check_payable(month: str, settled: Settled | None) -> Refusal | None:
    if settled is None or month < settled.month:
        return None
    if month > settled.month and (settled.left_on is None or month_of(settled.left_on) >= month):
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "payroll.claim_after_settlement",
        f"This person's full and final for {settled.month} is already approved, so a claim for"
        f" {month} would be paid nowhere. Decline it instead.",
    )
