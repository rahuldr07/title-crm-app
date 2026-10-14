from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum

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
    exceptions = [s.code for s in statuses if s.kind == EXCEPTION and s.code != current.code]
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
        return _conflict("orders.locked", "A canceled order cannot be changed.")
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


def _destination(
    state: OrderState, statuses: tuple[Status, ...], current: Status, seen: Seen
) -> Status | Refusal:
    target = _find(statuses, seen.to) if seen.to else None
    if target is None:
        return _invalid("orders.unknown_status", "There is no such status.")
    if target.code == CANCELED:
        return _invalid("orders.use_cancel", "Cancel an order with the cancel action.")
    if target.code == current.code:
        return _invalid("orders.same_status", "The order is already in that status.")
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
    return Change(CANCELED, None, None, state.due_at, None, (), (), None, seen.reason, seen.note)


def _reopen_target(statuses: tuple[Status, ...], to: str | None) -> Status | None:
    chain = main_chain(statuses)
    target = _find(statuses, to) if to else (chain[-1] if chain else None)
    return target if target is not None and target.kind == MAIN else None


def _not_reopenable(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Refusal | None:
    stale = _stale(state, seen)
    if stale is not None:
        return stale
    current = _find(statuses, state.status)
    if current is None:
        return _invalid("orders.unknown_status", "The order is in a status the company lacks.")
    if current.code == CANCELED:
        return _locked(current)
    if current.code != SENT:
        return _conflict("orders.not_sent", "Only a sent order can be reopened.")
    if _blank(seen.reason):
        return _invalid("orders.reason_required", "Reopening an order needs a reason.")
    return None


def reopen(state: OrderState, statuses: tuple[Status, ...], seen: Seen) -> Change | Refusal:
    refused = _not_reopenable(state, statuses, seen)
    if refused is not None:
        return refused
    target = _reopen_target(statuses, seen.to)
    if target is None:
        return _invalid("orders.reopen_target", "An order reopens into a main status.")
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
