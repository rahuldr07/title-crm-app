from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from enum import StrEnum
from fractions import Fraction
from uuid import UUID

from titlecrm.core.floors import hard_block
from titlecrm.core.refusal import Refusal

STAGES = ("search", "search_qc", "typing", "typing_qc", "rts")
COVERED_STAGES = frozenset({"search", "search_qc"})
PLAN_HORIZON_DAYS = 14
DEPARTMENT_RULE = "Department membership"
SELF_REVIEW_RULE = "Self-review"


class Cause(StrEnum):
    UNPLACED = "unplaced"
    AWAITING = "awaiting"
    NO_CANDIDATE = "no_candidate"
    ALL_BLOCKED = "all_blocked"
    COVERAGE = "coverage"
    UNAVAILABLE = "unavailable"
    AT_TARGET = "at_target"
    SELF_REVIEW = "self_review"


class RuleKind(StrEnum):
    BLOCK = "block"
    PREFER = "prefer"
    COVER = "cover"


class OnChange(StrEnum):
    NEW = "new"
    RERUN = "rerun"


class Source(StrEnum):
    AUTO = "auto"
    MANUAL = "manual"
    REPLACED = "replaced"


class Soft(StrEnum):
    RULE = "assignment.rule_blocked"
    PLACE = "assignment.outside_place"
    PRODUCT = "assignment.outside_product"
    UNAVAILABLE = "assignment.unavailable"
    OVER_TARGET = "assignment.over_target"


class Builtin(StrEnum):
    DEPARTMENT = "department"
    AVAILABILITY = "availability"
    TARGET = "target"
    SELF_REVIEW = "self_review"
    PLACE = "place"
    PRODUCT = "product"
    EMPTIEST = "emptiest"


LOCKED = frozenset({Builtin.DEPARTMENT, Builtin.SELF_REVIEW, Builtin.EMPTIEST})
HARD = frozenset({Builtin.DEPARTMENT, Builtin.SELF_REVIEW})
ADVICE: dict[Cause, tuple[str, str]] = {
    Cause.UNPLACED: (
        "Not given to anyone yet",
        "Pick a person, or use Assign all.",
    ),
    Cause.AWAITING: (
        "Waiting for a person to place it",
        "Automatic placement is off, so a lead places these by hand or switches it on.",
    ),
    Cause.NO_CANDIDATE: (
        "Nobody in the department",
        "Add a member to the department, or the stage cannot run at all.",
    ),
    Cause.ALL_BLOCKED: (
        "Every candidate is blocked by a rule",
        "Change the rule that excludes them, or place the stage by hand with a reason.",
    ),
    Cause.COVERAGE: (
        "Nobody covers that place or product",
        "Widen somebody's level, or add a person who already covers it.",
    ),
    Cause.UNAVAILABLE: (
        "Nobody available",
        "Wait for the day to change, cover the stage, or place it by hand with a reason.",
    ),
    Cause.AT_TARGET: (
        "Everyone at their daily target",
        "Raise a target, add someone to the department, or place it by hand with a reason.",
    ),
    Cause.SELF_REVIEW: (
        "Would be self-review",
        "Self-review is blocked, so the work waits rather than being checked by its author.",
    ),
}


@dataclass(frozen=True, slots=True)
class Coverage:
    all_states: bool
    states: frozenset[str]
    counties: Mapping[str, frozenset[UUID]]
    all_products: bool
    products: frozenset[UUID]


NO_LIMIT = Coverage(True, frozenset(), {}, True, frozenset())


def covers_place(coverage: Coverage, state: str, county_id: UUID | None) -> bool:
    if not coverage.all_states and state not in coverage.states:
        return False
    named = coverage.counties.get(state)
    if not named:
        return True
    return county_id is None or county_id in named


def covers_product(coverage: Coverage, product_id: UUID) -> bool:
    return coverage.all_products or product_id in coverage.products


@dataclass(frozen=True, slots=True)
class Person:
    account_id: UUID
    member_id: UUID
    name: str
    departments: frozenset[str]
    target: int
    coverage: Coverage
    position: int


@dataclass(frozen=True, slots=True)
class CustomRule:
    id: UUID
    name: str
    kind: RuleKind
    stage: str | None
    client_id: UUID | None
    product_id: UUID | None
    county_id: UUID | None
    state: str | None
    people: frozenset[UUID]


@dataclass(frozen=True, slots=True)
class Enforce:
    availability: bool = True
    target: bool = True
    place: bool = True
    product: bool = True


@dataclass(frozen=True, slots=True)
class Availability:
    open: frozenset[tuple[UUID, date]]

    def free(self, member_id: UUID, day: date) -> bool:
        return (member_id, day) in self.open


@dataclass(frozen=True, slots=True)
class Subject:
    stage: str
    client_id: UUID
    product_id: UUID
    state: str
    county_id: UUID | None


@dataclass(frozen=True, slots=True)
class Situation:
    people: tuple[Person, ...]
    rules: tuple[CustomRule, ...]
    enforce: Enforce
    availability: Availability
    pairs: Mapping[str, str]
    names: Mapping[str, str]
    holders: Mapping[str, UUID]
    loads: Mapping[tuple[UUID, date], int]
    day: date


@dataclass(frozen=True, slots=True)
class World:
    people: tuple[Person, ...]
    custom: tuple[CustomRule, ...]
    enforce: Enforce
    availability: Availability
    pairs: Mapping[str, str]
    names: Mapping[str, str]
    auto_stages: frozenset[str]
    auto_place: bool
    rerun: bool
    today: date
    plan_day: date


def situation(
    world: World,
    holders: Mapping[str, UUID],
    loads: Mapping[tuple[UUID, date], int],
    day: date,
) -> Situation:
    return Situation(
        world.people,
        world.custom,
        world.enforce,
        world.availability,
        world.pairs,
        world.names,
        holders,
        loads,
        day,
    )


@dataclass(frozen=True, slots=True)
class TraceStep:
    rule: str
    left: int
    note: str


@dataclass(frozen=True, slots=True)
class Pick:
    person: Person
    trace: tuple[TraceStep, ...]
    reason: str


@dataclass(frozen=True, slots=True)
class Stop:
    cause: Cause
    rule: str
    detail: str
    trace: tuple[TraceStep, ...]


@dataclass(frozen=True, slots=True)
class Violation:
    code: str
    name: str
    detail: str


@dataclass(frozen=True, slots=True)
class Verdict:
    hard: tuple[Violation, ...]
    soft: tuple[Violation, ...]


@dataclass(frozen=True, slots=True)
class Filter:
    key: str
    name: str
    hard: bool
    cause: Cause
    code: str
    allows: Callable[[Person], bool]
    detail: Callable[[Person], str]
    always: bool = False


def matches(rule: CustomRule, subject: Subject) -> bool:
    wanted = (
        (rule.stage, subject.stage),
        (rule.client_id, subject.client_id),
        (rule.product_id, subject.product_id),
        (rule.county_id, subject.county_id),
        (rule.state, subject.state),
    )
    return all(asked is None or asked == actual for asked, actual in wanted)


def related_stages(stage: str, pairs: Mapping[str, str]) -> tuple[str, ...]:
    worked = pairs.get(stage)
    checkers = sorted(qc for qc, checked in pairs.items() if checked == stage)
    return (*((worked,) if worked else ()), *checkers)


def self_review_with(situation: Situation, stage: str, account_id: UUID) -> str | None:
    for other in related_stages(stage, situation.pairs):
        if situation.holders.get(other) == account_id:
            return other
    return None


def load_of(situation: Situation, account_id: UUID) -> int:
    return situation.loads.get((account_id, situation.day), 0)


def _name(situation: Situation, stage: str) -> str:
    return situation.names.get(stage, stage)


def _worked_with(situation: Situation, stage: str, person: Person) -> str:
    other = self_review_with(situation, stage, person.account_id) or stage
    return f"{person.name} worked the {_name(situation, other)}"


def _custom(rule: CustomRule) -> Filter:
    blocking = rule.kind is RuleKind.BLOCK

    def allows(person: Person) -> bool:
        if blocking:
            return bool(rule.people) and person.member_id not in rule.people
        return person.member_id in rule.people

    def detail(person: Person) -> str:
        if blocking:
            return f"{rule.name} blocks {person.name}"
        return f"{rule.name} names other people"

    return Filter(
        key=f"rule:{rule.name}",
        name=rule.name,
        hard=False,
        cause=Cause.ALL_BLOCKED,
        code=Soft.RULE,
        allows=allows,
        detail=detail,
        always=True,
    )


def filters(situation: Situation, subject: Subject) -> list[Filter]:
    stage = subject.stage
    found = [
        Filter(
            Builtin.DEPARTMENT,
            DEPARTMENT_RULE,
            True,
            Cause.NO_CANDIDATE,
            Builtin.DEPARTMENT,
            lambda p: stage in p.departments,
            lambda p: f"{p.name} is not in {_name(situation, stage)}",
            always=True,
        )
    ]
    found += [
        _custom(r) for r in situation.rules if r.kind is not RuleKind.PREFER and matches(r, subject)
    ]
    if stage in COVERED_STAGES and situation.enforce.place:
        found.append(
            Filter(
                Builtin.PLACE,
                "State and county coverage",
                False,
                Cause.COVERAGE,
                Soft.PLACE,
                lambda p: covers_place(p.coverage, subject.state, subject.county_id),
                lambda p: f"{p.name} does not cover {subject.state}",
            )
        )
    if stage in COVERED_STAGES and situation.enforce.product:
        found.append(
            Filter(
                Builtin.PRODUCT,
                "Product coverage",
                False,
                Cause.COVERAGE,
                Soft.PRODUCT,
                lambda p: covers_product(p.coverage, subject.product_id),
                lambda p: f"{p.name} does not work this product",
            )
        )
    if situation.enforce.availability:
        found.append(
            Filter(
                Builtin.AVAILABILITY,
                "Availability",
                False,
                Cause.UNAVAILABLE,
                Soft.UNAVAILABLE,
                lambda p: situation.availability.free(p.member_id, situation.day),
                lambda p: f"{p.name} is not available on {situation.day.isoformat()}",
            )
        )
    if situation.enforce.target:
        found.append(
            Filter(
                Builtin.TARGET,
                "Daily target",
                False,
                Cause.AT_TARGET,
                Soft.OVER_TARGET,
                lambda p: load_of(situation, p.account_id) < p.target,
                lambda p: (
                    f"{p.name} would be at {load_of(situation, p.account_id) + 1} of {p.target}"
                ),
            )
        )
    found.append(
        Filter(
            Builtin.SELF_REVIEW,
            SELF_REVIEW_RULE,
            True,
            Cause.SELF_REVIEW,
            Builtin.SELF_REVIEW,
            lambda p: self_review_with(situation, stage, p.account_id) is None,
            lambda p: _worked_with(situation, stage, p),
        )
    )
    return found


def evaluate(situation: Situation, subject: Subject, person: Person) -> Verdict:
    hard: list[Violation] = []
    soft: list[Violation] = []
    for rule in filters(situation, subject):
        if rule.allows(person):
            continue
        violation = Violation(rule.code, rule.name, rule.detail(person))
        (hard if rule.hard else soft).append(violation)
    return Verdict(tuple(hard), tuple(soft))


def refuse_hard(verdict: Verdict) -> Refusal | None:
    return hard_block([v.name for v in verdict.hard])


def _stop_detail(situation: Situation, subject: Subject, rule: Filter) -> str:
    stage = _name(situation, subject.stage)
    details = {
        Cause.NO_CANDIDATE: f"Nobody belongs to {stage}",
        Cause.ALL_BLOCKED: f"{rule.name} left nobody eligible for {stage}",
        Cause.COVERAGE: f"Nobody in {stage} is covered for this order ({rule.name.lower()})",
        Cause.UNAVAILABLE: f"Everyone eligible for {stage} is off on {situation.day.isoformat()}",
        Cause.AT_TARGET: f"Everyone eligible for {stage} is at their daily target",
        Cause.SELF_REVIEW: "Everyone with room worked the paired stage",
        Cause.AWAITING: "Automatic placement is off for this stage",
    }
    return details[rule.cause]


def _rank(
    situation: Situation, subject: Subject
) -> Callable[[Person], tuple[tuple[bool, ...], bool, Fraction, int]]:
    preferring = [r for r in situation.rules if r.kind is RuleKind.PREFER and matches(r, subject)]

    def key(person: Person) -> tuple[tuple[bool, ...], bool, Fraction, int]:
        load = load_of(situation, person.account_id)
        return (
            tuple(person.member_id not in r.people for r in preferring),
            person.target <= 0,
            Fraction(load, max(person.target, 1)),
            person.position,
        )

    return key


def choose(situation: Situation, subject: Subject) -> Pick | Stop:
    pool = list(situation.people)
    trace: list[TraceStep] = []
    for rule in filters(situation, subject):
        before = len(pool)
        pool = [p for p in pool if rule.allows(p)]
        if rule.always or before != len(pool):
            trace.append(
                TraceStep(rule.key, len(pool), _note(situation, subject, rule, before, len(pool)))
            )
        if not pool:
            return Stop(rule.cause, rule.key, _stop_detail(situation, subject, rule), tuple(trace))
    ranked = sorted(pool, key=_rank(situation, subject))
    chosen = ranked[0]
    for preference in (
        r for r in situation.rules if r.kind is RuleKind.PREFER and matches(r, subject)
    ):
        if chosen.member_id in preference.people:
            trace.append(TraceStep(f"prefer:{preference.name}", len(ranked), preference.name))
    load = load_of(situation, chosen.account_id)
    reason = f"emptiest - {chosen.name} at {load} of {chosen.target}"
    trace.append(TraceStep(Builtin.EMPTIEST, 1, reason))
    return Pick(chosen, tuple(trace), reason)


def _note(situation: Situation, subject: Subject, rule: Filter, before: int, after: int) -> str:
    stage = _name(situation, subject.stage)
    if rule.key == Builtin.DEPARTMENT:
        return f"{after} in {stage}"
    return f"{rule.name} - {before} to {after}"


def staleness(verdict: Verdict, *, overridden: Sequence[str], strict: bool) -> list[Violation]:
    if verdict.hard:
        return list(verdict.hard)
    skipped = {*overridden, Soft.OVER_TARGET}
    open_soft = [v for v in verdict.soft if skipped.isdisjoint((v.code, *override_keys(v)))]
    urgent = [v for v in open_soft if v.code == Soft.UNAVAILABLE]
    if urgent:
        return urgent
    return open_soft if strict else []


class Away(StrEnum):
    HOLIDAY = "holiday"
    LEAVE = "leave"
    OFF_ROSTER = "off_roster"


def away(free: bool, holiday: bool, on_leave: bool) -> Away | None:
    if free:
        return None
    if holiday:
        return Away.HOLIDAY
    return Away.LEAVE if on_leave else Away.OFF_ROSTER


def uncovered(world: World, day: date, codes: Sequence[str]) -> list[str]:
    return [
        world.names.get(code, code)
        for code in codes
        if not any(
            code in p.departments and world.availability.free(p.member_id, day)
            for p in world.people
        )
    ]


def by_hand(world: World) -> World:
    return replace(
        world,
        enforce=replace(world.enforce, target=False),
        auto_place=True,
        auto_stages=frozenset(STAGES),
    )


def trace_json(steps: Sequence[TraceStep]) -> list[dict[str, object]]:
    return [{"rule": s.rule, "left": s.left, "note": s.note} for s in steps]


def soft_codes(verdict: Verdict) -> list[str]:
    return [v.code for v in verdict.soft]


def override_keys(*found: Violation) -> list[str]:
    return [f"{v.code}:{v.name}" if v.code == Soft.RULE else v.code for v in found]
