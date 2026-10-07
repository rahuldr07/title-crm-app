from dataclasses import dataclass
from datetime import datetime, timedelta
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


@dataclass(frozen=True, slots=True)
class NewOrderPlan:
    status: str
    turnaround_hours: int
    due_at: datetime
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


def stage_of(code: str) -> Stage | None:
    return Stage(code) if code in Stage else None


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
    rush = max(
        min(base, terms.rush_minimum_hours or MINIMUM_HOURS),
        _divided(base, terms.rush_divisor or RUSH_DIVISOR),
    )
    return min(rush, priority)


def main_chain(statuses: tuple[Status, ...]) -> list[Status]:
    return sorted((s for s in statuses if s.kind == MAIN), key=lambda s: s.position)


def plan_new_order(draft: NewOrder, now: datetime) -> NewOrderPlan | Refusal:
    if draft.received_at > now + timedelta(minutes=1):
        return _invalid("orders.received_in_future", "An order cannot be received in the future.")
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
        due_at=draft.received_at + timedelta(hours=hours),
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


def _stage_positions(statuses: tuple[Status, ...]) -> dict[Stage, int]:
    return {stage: found.position for stage in Stage if (found := _find(statuses, stage.value))}


def _finished_between(statuses: tuple[Status, ...], start: int, end: int) -> tuple[Stage, ...]:
    return tuple(s for s, at in _stage_positions(statuses).items() if start <= at < end)


def _reopened_from(statuses: tuple[Status, ...], start: int) -> tuple[Stage, ...]:
    return tuple(s for s, at in _stage_positions(statuses).items() if at >= start)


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
    paused_at, resume, due_at = state.paused_at, state.resume_status, state.due_at
    if target.pauses_clock:
        paused_at = paused_at or now
        resume = state.status if current.kind == MAIN else state.resume_status
    else:
        if paused_at is not None:
            due_at = due_at + (now - paused_at)
        paused_at, resume = None, None
    finish: tuple[Stage, ...] = ()
    reopen_stages: tuple[Stage, ...] = ()
    if target.code == SENT:
        finish = tuple(Stage)
    elif current.kind == MAIN and target.kind != EXCEPTION:
        if target.position > current.position:
            finish = _finished_between(statuses, current.position, target.position)
        else:
            reopen_stages = _reopened_from(statuses, target.position)
    return Change(
        target.code,
        resume,
        paused_at,
        due_at,
        finish,
        reopen_stages,
        stage_of(target.code),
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
    return Change(CANCELED, None, None, state.due_at, (), (), None, seen.reason, seen.note)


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
        (),
        _reopened_from(statuses, target.position),
        stage_of(target.code),
        seen.reason,
        seen.note,
    )
