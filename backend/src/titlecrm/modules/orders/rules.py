from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from typing import Literal
from uuid import UUID

from titlecrm.core.money import USD_CENTS
from titlecrm.core.refusal import Refusal, RefusalKind


class Tier(StrEnum):
    STANDARD = "standard"
    PRIORITY = "priority"
    RUSH = "rush"


class Stage(StrEnum):
    SEARCH = "search"
    SEARCH_QC = "search_qc"
    TYPING = "typing"
    TYPING_QC = "typing_qc"
    RTS = "rts"


class StageStatus(StrEnum):
    UNPLACED = "unplaced"
    ASSIGNED = "assigned"
    IN_PROGRESS = "in_progress"
    FINISHED = "finished"


class Standing(StrEnum):
    DONE = "done"
    CANCELED = "canceled"
    PAUSED = "paused"
    LATE = "late"
    SOON = "soon"
    OPEN = "open"


class EventKind(StrEnum):
    CREATED = "created"
    MOVED = "moved"
    CANCELLED = "cancelled"
    REOPENED = "reopened"
    RATED = "rated"
    PLACED = "placed"
    CHANGED = "changed"


class Logged(StrEnum):
    CREATED = "created"
    MOVED = "moved"
    CANCELLED = "cancelled"
    REOPENED = "reopened"
    RATED = "rated"
    PLACED = "placed"
    CHANGED = "changed"
    WORK_STARTED = "work_started"
    WORK_STOPPED = "work_stopped"
    NOTE_ADDED = "note_added"
    CHARGE_RECORDED = "charge_recorded"
    CHARGE_REMOVED = "charge_removed"
    WAIT_STARTED = "wait_started"
    WAIT_ENDED = "wait_ended"


class OrderAlert(StrEnum):
    WAITED = "waited"
    RESUMED = "resumed"
    SENT_BACK = "sent_back"


class ChargeKind(StrEnum):
    COUNTY_COPY = "county_copy"
    CERTIFIED_COPY = "certified_copy"
    RECORDING = "recording"
    COURT = "court"
    TAX_CERTIFICATE = "tax_certificate"
    ABSTRACTOR = "abstractor"
    COURIER = "courier"
    OTHER = "other"


class PaidHow(StrEnum):
    COMPANY_CARD = "company_card"
    PETTY_CASH = "petty_cash"
    OWN_MONEY = "own_money"


class StopReason(StrEnum):
    PAUSED = "paused"
    SWITCHED = "switched"
    FINISHED = "finished"
    HELD = "held"
    MOVED = "moved"
    REASSIGNED = "reassigned"
    UNASSIGNED = "unassigned"
    CANCELLED = "cancelled"
    CHECKED_OUT = "checked_out"
    SHIFT_ENDED = "shift_ended"


MAIN = "main"
EXCEPTION = "exception"
TERMINAL = "terminal"
SENT = "sent"
CANCELED = "canceled"
MINIMUM_HOURS = 4
BACKDATE_DAYS = 7
EARLIEST_RECEIPT = datetime(2000, 1, 1, tzinfo=UTC)
STAGE_OF_STATUS = {
    "search": Stage.SEARCH,
    "wip": Stage.SEARCH,
    "search_qc": Stage.SEARCH_QC,
    "typing": Stage.TYPING,
    "typing_qc": Stage.TYPING_QC,
    "rts": Stage.RTS,
    "upload": Stage.RTS,
}
STAGE_ORDER = tuple(Stage)
STAGE_NAMES = {
    Stage.SEARCH: "Search",
    Stage.SEARCH_QC: "Search QC",
    Stage.TYPING: "Typing",
    Stage.TYPING_QC: "Typing QC",
    Stage.RTS: "RTS",
}
SOON_HOURS = 4
PRIORITY_DIVISOR = 2
RUSH_DIVISOR = 4


@dataclass(frozen=True, slots=True)
class Status:
    code: str
    kind: str
    position: int
    pauses_clock: bool
    needs_reason: bool
    is_locked: bool
    name: str = ""
    retired: bool = False
    waiting_on: str | None = None

    @property
    def label(self) -> str:
        return self.name or self.code


@dataclass(frozen=True, slots=True)
class WaitRule:
    status: str
    stage: Stage
    who: Literal["holder", "department"]


@dataclass(frozen=True, slots=True)
class Mover:
    holder: UUID | None
    me: UUID | None
    works: frozenset[Stage]


@dataclass(frozen=True, slots=True)
class TierTerms:
    priority_divisor: int | None
    rush_divisor: int | None
    rush_minimum_hours: int | None


@dataclass(frozen=True, slots=True)
class NewOrder:
    tier: Tier
    promise_hours: int
    terms: TierTerms
    base_price: Decimal
    fee: Decimal
    received_at: datetime
    statuses: tuple[Status, ...]
    may_backdate: bool = False


@dataclass(frozen=True, slots=True)
class NewOrderPlan:
    status: str
    turnaround_hours: int
    fee: Decimal
    base_price: Decimal
    surcharge: Decimal


@dataclass(frozen=True, slots=True)
class OrderState:
    status: str
    resume_status: str | None
    paused_at: datetime | None
    due_at: datetime
    lock_version: int
    number: str = "This order"


@dataclass(frozen=True, slots=True)
class Seen:
    expected_status: str
    lock_version: int
    to: str | None = None
    reason: str | None = None
    note: str | None = None


@dataclass(frozen=True, slots=True)
class Change:
    status: str
    resume_status: str | None
    paused_at: datetime | None
    due_at: datetime
    resumed_from: datetime | None
    finish_stages: tuple[Stage, ...]
    reopen_stages: tuple[Stage, ...]
    start_stage: Stage | None
    reason: str | None
    note: str | None


def standing(status: str, paused_at: datetime | None, due_at: datetime, now: datetime) -> Standing:
    if status == SENT:
        return Standing.DONE
    if status == CANCELED:
        return Standing.CANCELED
    if paused_at is not None:
        return Standing.PAUSED
    if due_at < now:
        return Standing.LATE
    if due_at - now < timedelta(hours=SOON_HOURS):
        return Standing.SOON
    return Standing.OPEN


def _invalid(code: str, detail: str) -> Refusal:
    return Refusal(RefusalKind.INVALID, code, detail)


def _conflict(code: str, detail: str) -> Refusal:
    return Refusal(RefusalKind.CONFLICT, code, detail)


def _divided(base: int, divisor: int) -> int:
    return int((Decimal(base) / Decimal(divisor)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def tier_hours(base: int, tier: Tier, terms: TierTerms) -> int:
    if tier is Tier.STANDARD:
        return base
    priority = max(
        min(base, MINIMUM_HOURS), _divided(base, terms.priority_divisor or PRIORITY_DIVISOR)
    )
    if tier is Tier.PRIORITY:
        return priority
    floor = min(base, terms.rush_minimum_hours or MINIMUM_HOURS)
    rush = max(floor, _divided(base, terms.rush_divisor or RUSH_DIVISOR))
    return max(min(rush, priority), floor)


def main_chain(statuses: tuple[Status, ...]) -> list[Status]:
    return sorted((s for s in statuses if s.kind == MAIN), key=lambda s: s.position)


def check_received(received_at: datetime, now: datetime, may_backdate: bool) -> Refusal | None:
    if received_at < EARLIEST_RECEIPT:
        return _invalid("orders.received_before_2000", "An order cannot be received before 2000.")
    if received_at > now + timedelta(minutes=1):
        return _invalid("orders.received_in_future", "An order cannot be received in the future.")
    if not may_backdate and received_at < now - timedelta(days=BACKDATE_DAYS):
        return _invalid(
            "orders.received_too_far_back",
            f"An order cannot be received more than {BACKDATE_DAYS} days back without the right"
            " to backdate.",
        )
    return None


def plan_new_order(draft: NewOrder, now: datetime) -> NewOrderPlan | Refusal:
    late = check_received(draft.received_at, now, draft.may_backdate)
    if late is not None:
        return late
    chain = main_chain(draft.statuses)
    if not chain:
        return _invalid("orders.no_first_status", "The company has no main status to start from.")
    fee = USD_CENTS(draft.fee)
    if fee < draft.base_price:
        return _invalid("orders.fee_below_rate", "The fee cannot be below the rate card amount.")
    hours = tier_hours(draft.promise_hours, draft.tier, draft.terms)
    return NewOrderPlan(
        status=chain[0].code,
        turnaround_hours=hours,
        fee=fee,
        base_price=draft.base_price,
        surcharge=USD_CENTS(fee - draft.base_price),
    )


def _find(statuses: tuple[Status, ...], code: str) -> Status | None:
    return next((s for s in statuses if s.code == code), None)


def allowed_targets(state: OrderState, statuses: tuple[Status, ...]) -> list[str]:
    current = _find(statuses, state.status)
    if current is None or current.is_locked or current.kind == TERMINAL:
        return []
    exceptions = [
        s.code for s in statuses if s.kind == EXCEPTION and s.code != current.code and not s.retired
    ]
    if current.kind == EXCEPTION:
        resume = [state.resume_status] if state.resume_status else []
        return [*resume, *exceptions]
    chain = main_chain(statuses)
    at = next(i for i, s in enumerate(chain) if s.code == current.code)
    forward = chain[at + 1].code if at + 1 < len(chain) else SENT
    backward = [s.code for s in reversed(chain[:at])]
    return [forward, *backward, *exceptions]


def _stale(state: OrderState, seen: Seen) -> Refusal | None:
    if state.status != seen.expected_status:
        return _conflict(
            "orders.status_changed",
            "Someone moved this order after you opened it; reload to see where it is now.",
        )
    if state.lock_version != seen.lock_version:
        return _conflict(
            "orders.version_changed",
            "Someone changed this order after you opened it; reload to see the latest.",
        )
    return None


def _locked(current: Status) -> Refusal:
    if current.code == CANCELED:
        return _conflict(
            "orders.locked",
            "A canceled order cannot be changed; an admin can reopen it with a reason.",
        )
    return _conflict(
        "orders.locked", "A sent order is closed; an admin can reopen it with a reason."
    )


def _blank(text: str | None) -> bool:
    return text is None or not text.strip()


def stage_owning(statuses: tuple[Status, ...], code: str) -> Stage | None:
    target = _find(statuses, code)
    if target is None or target.kind != MAIN:
        return None
    owner: Stage | None = None
    for status in main_chain(statuses):
        owner = STAGE_OF_STATUS.get(status.code, owner)
        if status.code == code:
            return owner
    return None


def _stage_index(stage: Stage | None) -> int | None:
    return STAGE_ORDER.index(stage) if stage is not None else None


def _finished_between(left: Stage | None, entered: Stage | None) -> tuple[Stage, ...]:
    start, end = _stage_index(left), _stage_index(entered)
    return STAGE_ORDER[start:end] if start is not None and end is not None else ()


def _reopened_from(stage: Stage | None) -> tuple[Stage, ...]:
    at = _stage_index(stage)
    return STAGE_ORDER[at:] if at is not None else ()


def _open_status(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Status | Refusal:
    stale = _stale(state, seen)
    if stale is not None:
        return stale
    current = _find(statuses, state.status)
    if current is None:
        return _invalid("orders.unknown_status", "The order is in a status the company lacks.")
    if current.is_locked or current.kind == TERMINAL:
        return _locked(current)
    return current


def check_edit(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Refusal | None:
    found = _open_status(state, statuses, seen)
    return found if isinstance(found, Refusal) else None


def _unusable(target: Status, current: Status) -> Refusal | None:
    if target.retired:
        return _conflict(
            "orders.status_retired", f"{target.label} is retired, so nobody can set it now."
        )
    if target.code == CANCELED:
        return _invalid("orders.use_cancel", "Cancel an order with the cancel action.")
    if target.code == current.code:
        return _invalid("orders.same_status", "The order is already in that status.")
    return None


def _destination(
    state: OrderState, statuses: tuple[Status, ...], current: Status, seen: Seen
) -> Status | Refusal:
    target = _find(statuses, seen.to) if seen.to else None
    if target is None:
        return _invalid("orders.unknown_status", "There is no such status.")
    unusable = _unusable(target, current)
    if unusable is not None:
        return unusable
    if target.code not in allowed_targets(state, statuses):
        return _conflict(
            "orders.move_not_allowed",
            f"An order in {current.code} cannot move to {target.code}.",
        )
    if target.needs_reason and _blank(seen.reason):
        return _invalid("orders.reason_required", f"Moving to {target.code} needs a reason.")
    return target


def move(
    state: OrderState, statuses: tuple[Status, ...], seen: Seen, now: datetime
) -> Change | Refusal:
    current = _open_status(state, statuses, seen)
    if isinstance(current, Refusal):
        return current
    target = _destination(state, statuses, current, seen)
    if isinstance(target, Refusal):
        return target
    return _effects(state, statuses, (current, target), seen, now)


def _holds(mover: Mover) -> bool:
    return mover.me is not None and mover.holder == mover.me


def _cell(waits: tuple[WaitRule, ...], status: str, stage: Stage | None) -> WaitRule | None:
    return next((w for w in waits if w.status == status and w.stage == stage), None)


def may_wait(waits: tuple[WaitRule, ...], status: str, stage: Stage | None, mover: Mover) -> bool:
    cell = _cell(waits, status, stage)
    if cell is None or stage is None:
        return False
    return _holds(mover) or (cell.who == "department" and stage in mover.works)


def _not_yours() -> Refusal:
    return _forbidden(
        "orders.not_your_stage",
        "You can move an order one step on from a stage you hold; anything else is for a lead"
        " or an admin.",
    )


def _not_here(
    waits: tuple[WaitRule, ...], status: Status, stage: Stage | None, mover: Mover
) -> Refusal:
    cell = _cell(waits, status.code, stage)
    if not _holds(mover) and (cell is None or cell.who != "department"):
        return _not_yours()
    where = STAGE_NAMES[stage] if stage is not None else "this stage"
    return _forbidden(
        "orders.wait_not_at_stage",
        f"{status.label} cannot be set at {where}; a lead or an admin can set it.",
    )


def _lift(
    state: OrderState,
    statuses: tuple[Status, ...],
    waits: tuple[WaitRule, ...],
    seen: Seen,
    mover: Mover,
) -> Refusal | None:
    current = _find(statuses, state.status)
    if current is None:
        return _not_yours()
    stage = stage_owning(statuses, state.resume_status or "")
    target = _find(statuses, seen.to or "")
    if may_wait(waits, current.code, stage, mover):
        if seen.to is not None and seen.to == state.resume_status:
            return None
        if target is not None and target.kind == EXCEPTION:
            if may_wait(waits, target.code, stage, mover):
                return None
            return _not_here(waits, target, stage, mover)
    if _holds(mover):
        resume = _find(statuses, state.resume_status or "")
        waiting = resume.label if resume is not None else "your stage"
        return _conflict(
            "orders.waiting_on_status",
            f"{state.number} is on {current.label}, so {waiting} waits until a lead or an admin"
            f" takes it off {current.label}.",
        )
    return _not_yours()


def own_move(
    state: OrderState,
    statuses: tuple[Status, ...],
    waits: tuple[WaitRule, ...],
    seen: Seen,
    mover: Mover,
) -> Refusal | None:
    current = _find(statuses, state.status)
    if current is not None and current.kind == EXCEPTION:
        return _lift(state, statuses, waits, seen, mover)
    stage = stage_owning(statuses, state.status)
    target = _find(statuses, seen.to or "")
    if target is not None and target.kind == EXCEPTION:
        allowed = may_wait(waits, target.code, stage, mover)
        return None if allowed else _not_here(waits, target, stage, mover)
    return _onward(state, statuses, seen, mover)


def _onward(
    state: OrderState, statuses: tuple[Status, ...], seen: Seen, mover: Mover
) -> Refusal | None:
    stage = stage_owning(statuses, state.status)
    target = _find(statuses, seen.to or "")
    mine = _holds(mover) and stage is not None
    if mine and allowed_targets(state, statuses)[:1] == [seen.to]:
        return None
    checked = CHECKED.get(stage) if stage is not None else None
    if (
        mine
        and checked is not None
        and target is not None
        and stage_owning(statuses, target.code) == checked
    ):
        if _blank(seen.reason):
            return _invalid(
                "orders.reason_required", f"Sending work back to {target.label} needs a reason."
            )
        return None
    return _not_yours()


def alert_of(
    statuses: tuple[Status, ...], left: str, entered: str, lead: bool
) -> OrderAlert | None:
    before, after = _find(statuses, left), _find(statuses, entered)
    if before is None or after is None:
        return None
    if after.kind == EXCEPTION:
        return None if lead else OrderAlert.WAITED
    if after.kind != MAIN:
        return None
    if before.kind == EXCEPTION:
        return OrderAlert.RESUMED
    return OrderAlert.SENT_BACK if goes_back(statuses, left, entered) else None


def goes_back(statuses: tuple[Status, ...], status: str, to: str | None) -> bool:
    left = _stage_index(stage_owning(statuses, status))
    entered = _stage_index(stage_owning(statuses, to)) if to else None
    return left is not None and entered is not None and entered < left


def _effects(
    state: OrderState,
    statuses: tuple[Status, ...],
    between: tuple[Status, Status],
    seen: Seen,
    now: datetime,
) -> Change:
    current, target = between
    paused_at: datetime | None = state.paused_at
    resumed_from: datetime | None = None
    if target.kind == EXCEPTION:
        resume = state.status if current.kind == MAIN else state.resume_status
    else:
        resume = None
    if target.kind == EXCEPTION and target.pauses_clock:
        paused_at = paused_at or now
    elif paused_at is not None:
        resumed_from, paused_at = paused_at, None
    finish: tuple[Stage, ...] = ()
    reopen_stages: tuple[Stage, ...] = ()
    start: Stage | None = None
    if target.code == SENT:
        finish = STAGE_ORDER
    elif target.kind == MAIN:
        start = stage_owning(statuses, target.code)
        if current.kind == MAIN:
            before = stage_owning(statuses, current.code)
            moved = (_stage_index(start) or 0) - (_stage_index(before) or 0)
            if moved > 0:
                finish = _finished_between(before, start)
            elif moved < 0:
                reopen_stages = _reopened_from(start)
    return Change(
        target.code,
        resume,
        paused_at,
        state.due_at,
        resumed_from,
        finish,
        reopen_stages,
        start,
        seen.reason,
        seen.note,
    )


def cancel(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Change | Refusal:
    current = _open_status(state, statuses, seen)
    if isinstance(current, Refusal):
        return current
    if _find(statuses, CANCELED) is None:
        return _invalid("orders.unknown_status", "The company lacks the Canceled status.")
    if _blank(seen.reason):
        return _invalid("orders.reason_required", "Canceling an order needs a reason.")
    left = state.status if current.kind == MAIN else state.resume_status
    return Change(
        CANCELED, left, None, state.due_at, state.paused_at, (), (), None, seen.reason, seen.note
    )


def _reopen_target(statuses: tuple[Status, ...], to: str | None) -> Status | None:
    chain = main_chain(statuses)
    target = _find(statuses, to) if to else (chain[-1] if chain else None)
    return target if target is not None and target.kind == MAIN else None


def _canceled_on(state: OrderState, statuses: tuple[Status, ...]) -> Status | None:
    if state.status != CANCELED:
        return None
    chain = main_chain(statuses)
    left = _find(statuses, state.resume_status or "")
    if left is not None and left.kind == MAIN:
        return left
    return chain[0] if chain else None


def _not_reopenable(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Refusal | None:
    stale = _stale(state, seen)
    if stale is not None:
        return stale
    current = _find(statuses, state.status)
    if current is None:
        return _invalid("orders.unknown_status", "The order is in a status the company lacks.")
    if current.code not in (SENT, CANCELED):
        return _conflict("orders.not_sent", "Only a sent or canceled order can be reopened.")
    if _blank(seen.reason):
        return _invalid("orders.reason_required", "Reopening an order needs a reason.")
    return None


def reopen(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Change | Refusal:
    refused = _not_reopenable(state, statuses, seen)
    if refused is not None:
        return refused
    left = _canceled_on(state, statuses)
    target = _reopen_target(statuses, seen.to or (left.code if left else None))
    if target is None:
        return _invalid("orders.reopen_target", "An order reopens into a main status.")
    if left is not None and target.position > left.position:
        return _conflict(
            "orders.reopen_forward",
            f"{state.number} was canceled on {left.label}, so it comes back on {left.label} or an"
            " earlier status, and finishing that stage moves it on.",
        )
    return Change(
        target.code,
        None,
        None,
        state.due_at,
        None,
        (),
        _reopened_from(stage_owning(statuses, target.code)),
        stage_owning(statuses, target.code),
        seen.reason,
        seen.note,
    )


CHECKED = {Stage.SEARCH_QC: Stage.SEARCH, Stage.TYPING_QC: Stage.TYPING}
CHECKER_OF = {stage: checker for checker, stage in CHECKED.items()}
RATED_STAGES = tuple(CHECKED.values())
CRITERIA = ("accuracy", "completeness", "format")
DEFECT_AT = 3
SCORE_MIN = 1
SCORE_MAX = 5
CENT = Decimal("0.01")
PERCENT = Decimal(100)


@dataclass(frozen=True, slots=True)
class Scores:
    accuracy: int
    completeness: int
    format: int

    def values(self) -> tuple[int, int, int]:
        return (self.accuracy, self.completeness, self.format)


@dataclass(frozen=True, slots=True)
class RateFacts:
    order_status: str
    rater: UUID
    work_finished: bool
    rated: UUID | None
    checker_status: StageStatus
    checker_finisher: UUID | None
    checker_assignee: UUID | None
    rates_any: bool
    score: int
    threshold: int
    note: str | None


@dataclass(frozen=True, slots=True)
class Worked:
    finisher: UUID | None
    rated: UUID | None
    rater: UUID | None
    checker_finisher: UUID | None


@dataclass(frozen=True, slots=True)
class Summary:
    count: int
    accuracy: Decimal | None
    completeness: Decimal | None
    format: Decimal | None
    overall: Decimal | None
    score: Decimal | None
    defects: int
    defect_rate: Decimal | None


def _forbidden(code: str, detail: str) -> Refusal:
    return Refusal(RefusalKind.FORBIDDEN, code, detail)


def check_score(score: int) -> Refusal | None:
    if not SCORE_MIN <= score <= SCORE_MAX:
        return _invalid("quality.score_range", "A score is a whole number from 1 to 5.")
    return None


def check_scores(scores: Scores) -> Refusal | None:
    return next(filter(None, map(check_score, scores.values())), None)


def check_threshold(threshold: int) -> Refusal | None:
    if not SCORE_MIN <= threshold < SCORE_MAX:
        return _invalid("quality.threshold_range", "A defect line is a score from 1 to 4.")
    return None


def overall(scores: Scores) -> Decimal:
    return (Decimal(sum(scores.values())) / 3).quantize(CENT, rounding=ROUND_HALF_UP)


def score_of(scores: Scores) -> int:
    return min(scores.values())


def is_defect(score: int, threshold: int = DEFECT_AT) -> bool:
    return score <= threshold


def lowest(scores: Scores) -> str | None:
    floor = min(scores.values())
    if floor >= SCORE_MAX:
        return None
    return CRITERIA[scores.values().index(floor)]


def rate_unfinished() -> Refusal:
    return _conflict(
        "quality.nothing_to_rate",
        "The stage has not been finished by anyone yet, so there is nothing to rate.",
    )


def rate(facts: RateFacts) -> Refusal | None:
    if facts.order_status == CANCELED:
        return _conflict("orders.locked", "A canceled order cannot be changed.")
    if not facts.work_finished or facts.rated is None:
        return rate_unfinished()
    if facts.checker_status not in (StageStatus.IN_PROGRESS, StageStatus.FINISHED):
        return _conflict(
            "quality.qc_not_open",
            "A stage is rated while its QC stage is open, before the QC stage finishes.",
        )
    if facts.rater == facts.rated:
        return _forbidden(
            "quality.self_rating", "That stage is your own work, and nobody rates their own stage."
        )
    return _qc_rater(facts) or check_score(facts.score) or _described(facts)


def _described(facts: RateFacts) -> Refusal | None:
    if is_defect(facts.score, facts.threshold) and _blank(facts.note):
        return _invalid(
            "quality.defect_needs_note",
            "Say what was wrong, with the field and the page, before you pass a defect.",
        )
    return None


def _qc_rater(facts: RateFacts) -> Refusal | None:
    if facts.checker_status is StageStatus.FINISHED:
        if facts.checker_finisher != facts.rater:
            return _forbidden(
                "quality.not_qc_finisher",
                "Only the person who finished the QC stage can change its rating.",
            )
        return None
    if facts.checker_assignee is not None and facts.checker_assignee != facts.rater:
        return _forbidden(
            "quality.not_qc_holder",
            "The person holding the QC stage rates it; a lead can take the QC stage first.",
        )
    if facts.checker_assignee is None and not facts.rates_any:
        return _forbidden(
            "quality.not_qc_holder",
            "Nobody holds the QC stage yet, so a lead or an admin rates this stage.",
        )
    return None


def unrated(
    checkers: tuple[Stage, ...],
    finishing_now: frozenset[Stage],
    mover: UUID | None,
    held: Mapping[Stage, Worked],
) -> list[Stage]:
    missing: list[Stage] = []
    for checker in checkers:
        stage = CHECKED[checker]
        work = held.get(stage)
        closer = mover if checker in finishing_now else work.checker_finisher if work else None
        counts = (
            work is not None
            and work.finisher is not None
            and work.rated == work.finisher
            and work.rater is not None
            and work.rater != work.finisher
            and work.rater == closer
        )
        if not counts:
            missing.append(stage)
    return missing


def rating_required(missing: list[Stage]) -> Refusal | None:
    if not missing:
        return None
    names = ", ".join(stage.value for stage in missing)
    return _conflict(
        "quality.rating_required",
        f"QC ratings are required before this move, and {names} has no rating from someone"
        " other than the person who worked it.",
    )


def _average(total: int, count: int, per: int) -> Decimal:
    return (Decimal(total) / (count * per)).quantize(CENT, rounding=ROUND_HALF_UP)


def summarize(count: int, sums: Scores, score: int, defects: int) -> Summary:
    if count == 0:
        return Summary(0, None, None, None, None, None, 0, None)
    return Summary(
        count,
        _average(sums.accuracy, count, 1),
        _average(sums.completeness, count, 1),
        _average(sums.format, count, 1),
        _average(sum(sums.values()), count, 3),
        _average(score, count, 1),
        defects,
        (Decimal(defects) * PERCENT / count).quantize(CENT, rounding=ROUND_HALF_UP),
    )


def not_holder(holder: UUID | None, me: UUID | None) -> Refusal | None:
    if holder is None or holder != me:
        return _forbidden(
            "orders.not_your_stage", "Only the person who holds this stage can start or pause it."
        )
    return None


def work_refusal(
    holder: UUID | None, me: UUID | None, stage: Stage, status: str, paused: bool
) -> Refusal | None:
    refusal = not_holder(holder, me)
    if refusal is not None:
        return refusal
    if paused or STAGE_OF_STATUS.get(status) is not stage:
        return _conflict(
            "orders.stage_not_current",
            "This order is not on that stage now; start it when it reaches you.",
        )
    return None


IDLE_AFTER = timedelta(minutes=30)


class DeskState(StrEnum):
    WORKING = "working"
    IDLE = "idle"
    WAITING = "waiting"
    DONE = "done"
    OFF = "off"
    LEAVE = "leave"


@dataclass(frozen=True, slots=True)
class Presence:
    on_since: datetime | None
    on_leave: bool
    working: bool
    to_do: int
    last_action_at: datetime | None


def desk_state(p: Presence, now: datetime) -> DeskState:
    if p.working:
        return DeskState.WORKING
    if p.on_leave:
        return DeskState.LEAVE
    if p.on_since is None:
        return DeskState.OFF
    if p.to_do == 0:
        return DeskState.DONE
    quiet_since = max(p.on_since, p.last_action_at) if p.last_action_at else p.on_since
    return DeskState.IDLE if now - quiet_since >= IDLE_AFTER else DeskState.WAITING
