from dataclasses import dataclass, replace
from datetime import date
from uuid import UUID

from titlecrm.modules.assignment import rules
from titlecrm.modules.assignment.rules import Cause, Person, TraceStep, Verdict, Violation, World

type Loads = dict[tuple[UUID, date], int]
GONE = "assignment.person_gone"


@dataclass(frozen=True, slots=True)
class StageFacts:
    stage: str
    finished: bool
    assignee: UUID | None
    worker: UUID | None
    planned_on: date | None
    overridden: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class OrderFacts:
    client_id: UUID
    product_id: UUID
    state: str
    county_id: UUID | None
    stages: tuple[StageFacts, ...]

    def of(self, stage: str) -> StageFacts:
        return next(s for s in self.stages if s.stage == stage)

    def subject(self, stage: str) -> rules.Subject:
        return rules.Subject(stage, self.client_id, self.product_id, self.state, self.county_id)

    def holders(self, apart: str | None = None) -> dict[str, UUID]:
        held: dict[str, UUID] = {}
        for s in self.stages:
            who = s.worker or s.assignee
            if s.stage != apart and who is not None:
                held[s.stage] = who
        return held


@dataclass(frozen=True, slots=True)
class Placed:
    stage: str
    person: Person
    day: date
    trace: tuple[TraceStep, ...]
    reason: str


@dataclass(frozen=True, slots=True)
class Unplaced:
    stage: str
    cause: Cause
    rule: str
    detail: str
    trace: tuple[TraceStep, ...]


@dataclass(frozen=True, slots=True)
class Assessment:
    person: Person
    verdict: Verdict


def bump(loads: Loads, account_id: UUID, day: date, by: int = 1) -> None:
    key = (account_id, day)
    loads[key] = max(0, loads.get(key, 0) + by)


def waits(world: World, stage: StageFacts) -> Unplaced | None:
    if world.auto_place and stage.stage in world.auto_stages:
        return None
    return Unplaced(
        stage.stage,
        Cause.AWAITING,
        "auto_place",
        "Automatic placement is off for this stage, so a lead places it",
        (),
    )


def diagnose(
    world: World, facts: OrderFacts, stage: str, loads: Loads, day: date
) -> rules.Pick | Unplaced:
    held = waits(world, facts.of(stage))
    if held is not None:
        return held
    found = rules.choose(
        rules.situation(world, facts.holders(apart=stage), loads, day), facts.subject(stage)
    )
    if isinstance(found, rules.Stop):
        return Unplaced(stage, found.cause, found.rule, found.detail, found.trace)
    return found


def place_order(
    world: World, facts: OrderFacts, loads: Loads, day: date, only: frozenset[str] | None = None
) -> tuple[list[Placed], list[Unplaced]]:
    holders = facts.holders()
    placed: list[Placed] = []
    left: list[Unplaced] = []
    for stage in facts.stages:
        if stage.finished or stage.assignee is not None:
            continue
        if only is not None and stage.stage not in only:
            continue
        held = waits(world, stage)
        if held is not None:
            left.append(held)
            continue
        found = rules.choose(
            rules.situation(world, holders, loads, day), facts.subject(stage.stage)
        )
        if isinstance(found, rules.Stop):
            left.append(Unplaced(stage.stage, found.cause, found.rule, found.detail, found.trace))
            continue
        bump(loads, found.person.account_id, day)
        holders[stage.stage] = found.person.account_id
        placed.append(Placed(stage.stage, found.person, day, found.trace, found.reason))
    return placed, left


def person_of(world: World, member_id: UUID) -> Person | None:
    return next((p for p in world.people if p.member_id == member_id), None)


def person_by_account(world: World, account_id: UUID) -> Person | None:
    return next((p for p in world.people if p.account_id == account_id), None)


@dataclass(frozen=True, slots=True)
class Plan:
    loads: Loads
    day: date


def assess(world: World, facts: OrderFacts, stage: str, person: Person, plan: Plan) -> Assessment:
    shown = rules.situation(world, facts.holders(apart=stage), plan.loads, plan.day)
    return Assessment(person, rules.evaluate(shown, facts.subject(stage), person))


def find_stale(
    world: World, facts: OrderFacts, stage: str, loads: Loads, *, strict: bool
) -> list[Violation]:
    held = facts.of(stage)
    if held.assignee is None:
        return []
    person = person_by_account(world, held.assignee)
    if person is None:
        return [Violation(GONE, "Active employment", "That person has left or been disabled")]
    day = max(held.planned_on or world.today, world.today)
    shown = rules.situation(world, facts.holders(apart=stage), loads, day)
    verdict = rules.evaluate(shown, facts.subject(stage), person)
    return rules.staleness(verdict, overridden=held.overridden, strict=strict)


def without(facts: OrderFacts, stages: set[str]) -> OrderFacts:
    return replace(
        facts,
        stages=tuple(
            replace(s, assignee=None, planned_on=None, overridden=()) if s.stage in stages else s
            for s in facts.stages
        ),
    )
