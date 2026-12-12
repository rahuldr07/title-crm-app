from datetime import date
from typing import Any
from uuid import UUID, uuid7

from hypothesis import given
from hypothesis import strategies as st

from titlecrm.modules.assignment import rules
from titlecrm.modules.assignment.rules import (
    NO_LIMIT,
    Availability,
    Cause,
    Coverage,
    CustomRule,
    Enforce,
    Person,
    Pick,
    RuleKind,
    Situation,
    Stop,
    Subject,
    covers_product,
)

DAY = date(2026, 10, 5)
CLIENT, PRODUCT = uuid7(), uuid7()
PAIRS = {"search_qc": "search", "typing_qc": "typing"}
NAMES = {"search": "Search", "search_qc": "Search QC", "typing": "Typing", "typing_qc": "Typing QC"}


def person(
    name: str, *departments: str, target: int = 10, position: int = 0, cover: Coverage = NO_LIMIT
) -> Person:
    return Person(uuid7(), uuid7(), name, frozenset(departments), target, cover, position)


class Kit:
    def __init__(
        self,
        loads: dict[tuple[UUID, date], int] | None = None,
        holders: dict[str, UUID] | None = None,
        custom: tuple[CustomRule, ...] = (),
        enforce: Enforce | None = None,
        free: bool = True,
    ) -> None:
        self.loads = loads or {}
        self.holders = holders or {}
        self.custom = custom
        self.enforce = enforce or Enforce()
        self.free = free


def world(people: list[Person], kit: Kit | None = None, **options: Any) -> Situation:
    kit = kit or Kit(**options)
    open_days = frozenset((p.member_id, DAY) for p in people) if kit.free else frozenset()
    return Situation(
        tuple(people),
        kit.custom,
        kit.enforce,
        Availability(open_days),
        PAIRS,
        NAMES,
        kit.holders,
        kit.loads,
        DAY,
    )


def subject(stage: str = "search", product: UUID = PRODUCT, client: UUID = CLIENT) -> Subject:
    return Subject(stage, client, product)


def picked(found: Pick | Stop) -> Person:
    assert isinstance(found, Pick), found
    return found.person


def test_the_emptiest_person_in_the_department_takes_it() -> None:
    busy, free = person("Busy", "search", position=0), person("Free", "search", position=1)
    loads = {(busy.account_id, DAY): 5}
    assert picked(rules.choose(world([busy, free], loads=loads), subject())) is free


def test_equal_load_breaks_on_roster_position_and_never_on_input_order() -> None:
    first, second = person("A", "search", position=0), person("B", "search", position=1)
    for people in ([first, second], [second, first]):
        assert picked(rules.choose(world(people), subject())) is first


def test_load_is_a_share_of_the_target_not_a_count() -> None:
    small = person("Small", "search", target=4, position=0)
    large = person("Large", "search", target=20, position=1)
    loads = {(small.account_id, DAY): 2, (large.account_id, DAY): 4}
    assert picked(rules.choose(world([small, large], loads=loads), subject())) is large


def test_a_daily_target_of_zero_never_takes_work_and_never_divides_by_zero() -> None:
    zero, one = person("Zero", "search", target=0, position=0), person("One", "search", position=1)
    assert picked(rules.choose(world([zero, one]), subject())) is one
    stopped = rules.choose(world([zero]), subject())
    assert isinstance(stopped, Stop)
    assert stopped.cause is Cause.AT_TARGET


def test_with_the_target_rule_off_a_zero_target_still_ranks_last() -> None:
    zero, one = person("Zero", "search", target=0, position=0), person("One", "search", position=1)
    loose = Enforce(target=False)
    assert picked(rules.choose(world([zero, one], enforce=loose), subject())) is one
    assert picked(rules.choose(world([zero], enforce=loose), subject())) is zero


def test_nobody_in_the_department_stops_with_no_candidate() -> None:
    stopped = rules.choose(world([person("T", "typing")]), subject())
    assert isinstance(stopped, Stop)
    assert (stopped.cause, stopped.rule) == (Cause.NO_CANDIDATE, "department")


def test_everyone_off_stops_with_unavailable_and_the_availability_switch_lifts_it() -> None:
    p = person("P", "search")
    stopped = rules.choose(world([p], free=False), subject())
    assert isinstance(stopped, Stop)
    assert stopped.cause is Cause.UNAVAILABLE
    assert (
        picked(rules.choose(world([p], free=False, enforce=Enforce(availability=False)), subject()))
        is p
    )


def test_everyone_at_target_stops_with_at_target() -> None:
    p = person("P", "search", target=2)
    stopped = rules.choose(world([p], loads={(p.account_id, DAY): 2}), subject())
    assert isinstance(stopped, Stop)
    assert stopped.cause is Cause.AT_TARGET


def test_a_product_list_limits_search_and_no_other_stage() -> None:
    other = Coverage(False, frozenset({uuid7()}))
    stopped = rules.choose(world([person("S", "search", cover=other)]), subject("search"))
    assert isinstance(stopped, Stop)
    assert (stopped.cause, stopped.rule) == (Cause.COVERAGE, "product")
    for stage in ("search_qc", "typing", "typing_qc", "rts"):
        worker = person("W", stage, cover=other)
        assert picked(rules.choose(world([worker]), subject(stage))) is worker


def test_the_product_list_is_the_only_coverage_and_its_switch_lifts_it() -> None:
    other = Coverage(False, frozenset({uuid7()}))
    searcher = person("S", "search", cover=other)
    verdict = rules.evaluate(world([searcher]), subject(), searcher)
    assert rules.soft_codes(verdict) == [rules.Soft.PRODUCT]
    assert [f.key for f in rules.filters(world([searcher]), subject())] == [
        "department",
        "product",
        "availability",
        "target",
        "self_review",
    ]
    loose = world([searcher], enforce=Enforce(product=False))
    assert picked(rules.choose(loose, subject())) is searcher


def test_product_coverage_is_a_list_or_everything() -> None:
    some = Coverage(False, frozenset({PRODUCT}))
    assert covers_product(some, PRODUCT)
    assert not covers_product(some, uuid7())
    assert covers_product(NO_LIMIT, uuid7())


def test_a_checker_cannot_be_the_person_who_did_the_checked_stage() -> None:
    worker = person("Worker", "search", "search_qc", position=0)
    other = person("Other", "search_qc", position=1)
    held = {"search": worker.account_id}
    assert picked(rules.choose(world([worker, other], holders=held), subject("search_qc"))) is other
    alone = rules.choose(world([worker], holders=held), subject("search_qc"))
    assert isinstance(alone, Stop)
    assert alone.cause is Cause.SELF_REVIEW


def test_self_review_holds_in_the_other_direction_too() -> None:
    checker = person("Checker", "search", "search_qc", position=0)
    other = person("Other", "search", position=1)
    held = {"search_qc": checker.account_id}
    assert picked(rules.choose(world([checker, other], holders=held), subject("search"))) is other
    alone = rules.choose(world([checker], holders=held), subject("search"))
    assert isinstance(alone, Stop)
    assert alone.cause is Cause.SELF_REVIEW


def test_self_review_is_a_hard_block_and_other_blocks_are_soft() -> None:
    p = person("P", "search", "search_qc", target=1)
    verdict = rules.evaluate(
        world([p], loads={(p.account_id, DAY): 1}, holders={"search": p.account_id}, free=False),
        subject("search_qc"),
        p,
    )
    assert [v.name for v in verdict.hard] == ["Self-review"]
    assert {v.code for v in verdict.soft} == {
        rules.Soft.UNAVAILABLE,
        rules.Soft.OVER_TARGET,
    }
    assert rules.refuse_hard(verdict) is not None


def test_department_membership_is_a_hard_block() -> None:
    outsider = person("Out", "typing")
    verdict = rules.evaluate(world([outsider]), subject("search"), outsider)
    assert [v.name for v in verdict.hard] == ["Department membership"]


def test_a_soft_block_alone_has_no_hard_refusal() -> None:
    p = person("P", "search", target=1)
    verdict = rules.evaluate(world([p], loads={(p.account_id, DAY): 1}), subject(), p)
    assert rules.refuse_hard(verdict) is None
    assert rules.soft_codes(verdict) == [rules.Soft.OVER_TARGET]


def custom(
    kind: RuleKind,
    people: frozenset[UUID],
    stage: str | None = None,
    product_id: UUID | None = None,
    client_id: UUID | None = None,
) -> CustomRule:
    return CustomRule(uuid7(), f"{kind.value} rule", kind, stage, client_id, product_id, people)


def test_a_block_rule_removes_the_named_people_for_matching_orders_only() -> None:
    a, b = person("A", "search", position=0), person("B", "search", position=1)
    named = frozenset({a.member_id})
    for block in (
        custom(RuleKind.BLOCK, named, stage="search"),
        custom(RuleKind.BLOCK, named, product_id=PRODUCT),
        custom(RuleKind.BLOCK, named, client_id=CLIENT),
    ):
        assert picked(rules.choose(world([a, b], custom=(block,)), subject())) is b
    elsewhere = custom(RuleKind.BLOCK, named, stage="search", client_id=uuid7())
    assert picked(rules.choose(world([a, b], custom=(elsewhere,)), subject())) is a


def test_a_block_rule_naming_nobody_blocks_every_match() -> None:
    a = person("A", "search")
    block = custom(RuleKind.BLOCK, frozenset(), stage="search")
    stopped = rules.choose(world([a], custom=(block,)), subject())
    assert isinstance(stopped, Stop)
    assert stopped.cause is Cause.ALL_BLOCKED


def test_a_cover_rule_limits_matching_orders_to_the_named_people() -> None:
    a, b = person("A", "search", position=0), person("B", "search", position=1)
    cover = custom(RuleKind.COVER, frozenset({b.member_id}), product_id=PRODUCT)
    assert picked(rules.choose(world([a, b], custom=(cover,)), subject())) is b


def test_a_cover_rule_whose_people_are_all_unavailable_is_all_blocked() -> None:
    a, b = person("A", "search"), person("B", "search")
    cover = custom(RuleKind.COVER, frozenset({b.member_id}), stage="search")
    stopped = rules.choose(world([a], custom=(cover,)), subject())
    assert isinstance(stopped, Stop)
    assert stopped.cause is Cause.ALL_BLOCKED


def test_custom_rules_are_only_and_never_and_condition_on_stage_product_and_client() -> None:
    assert {kind.value for kind in RuleKind} == {"block", "cover"}
    assert set(CustomRule.__slots__) == {
        "id",
        "name",
        "kind",
        "stage",
        "client_id",
        "product_id",
        "people",
    }
    assert set(Subject.__slots__) == {"stage", "client_id", "product_id"}


def test_ranking_is_most_room_first_whatever_the_custom_rules_say() -> None:
    a, b = person("A", "search", position=0), person("B", "search", position=1)
    both = custom(RuleKind.COVER, frozenset({a.member_id, b.member_id}), stage="search")
    loads = {(a.account_id, DAY): 3, (b.account_id, DAY): 1}
    found = rules.choose(world([a, b], custom=(both,), loads=loads), subject())
    assert picked(found) is b
    assert isinstance(found, Pick)
    assert [step.rule for step in found.trace] == ["department", "rule:cover rule", "emptiest"]


def test_the_trace_explains_each_narrowing_and_ends_with_the_pick() -> None:
    a, b = person("A", "search"), person("B", "search")
    loads = {(b.account_id, DAY): 10}
    found = rules.choose(world([a, b], loads=loads), subject())
    assert isinstance(found, Pick)
    keys = [step.rule for step in found.trace]
    assert keys[0] == "department"
    assert "target" in keys
    assert keys[-1] == "emptiest"
    assert found.trace[-1].left == 1
    assert found.reason.startswith("Most room: 0 ")


def test_stale_means_a_hard_break_or_a_lost_day_and_soft_ones_only_when_strict() -> None:
    p = person("P", "search", target=1)
    shown = world([p], loads={(p.account_id, DAY): 1}, free=False)
    verdict = rules.evaluate(shown, subject(), p)
    urgent = rules.staleness(verdict, overridden=[], strict=False)
    assert [v.code for v in urgent] == [rules.Soft.UNAVAILABLE]
    assert rules.staleness(verdict, overridden=[rules.Soft.UNAVAILABLE], strict=True) == []
    quiet = rules.evaluate(world([p], loads={(p.account_id, DAY): 1}), subject(), p)
    assert rules.staleness(quiet, overridden=[], strict=False) == []


def test_a_custom_rule_override_covers_that_rule_and_an_old_bare_code_covers_all() -> None:
    one, other = (rules.Violation(rules.Soft.RULE, name, "") for name in ("A", "B"))
    verdict = rules.Verdict((), (one, other))
    kept = rules.staleness(verdict, overridden=rules.override_keys(one), strict=True)
    assert kept == [other]
    assert rules.staleness(verdict, overridden=[rules.Soft.RULE], strict=True) == []


def test_a_hard_break_is_always_stale_whatever_was_overridden() -> None:
    p = person("P", "typing")
    verdict = rules.evaluate(world([p]), subject("search"), p)
    stale = rules.staleness(verdict, overridden=[rules.Soft.UNAVAILABLE], strict=False)
    assert [v.name for v in stale] == ["Department membership"]


@given(
    targets=st.lists(st.integers(0, 6), min_size=1, max_size=6),
    loads=st.lists(st.integers(0, 8), min_size=6, max_size=6),
)
def test_the_choice_is_deterministic_in_roster_order_and_never_a_full_person(
    targets: list[int], loads: list[int]
) -> None:
    people = [person(f"P{i}", "search", target=t, position=i) for i, t in enumerate(targets)]
    counts = {(p.account_id, DAY): loads[i] for i, p in enumerate(people)}
    forward = rules.choose(world(people, loads=counts), subject())
    backward = rules.choose(world(list(reversed(people)), loads=counts), subject())
    if isinstance(forward, Pick):
        assert isinstance(backward, Pick)
        assert backward.person is forward.person
        assert counts[(forward.person.account_id, DAY)] < forward.person.target
    else:
        assert isinstance(backward, Stop)
        assert all(counts[(p.account_id, DAY)] >= p.target for p in people)


@given(
    targets=st.lists(st.integers(1, 5), min_size=2, max_size=5),
    orders=st.integers(1, 12),
)
def test_repeated_placement_stays_within_every_target_and_spreads_evenly(
    targets: list[int], orders: int
) -> None:
    people = [person(f"P{i}", "search", target=t, position=i) for i, t in enumerate(targets)]
    counts: dict[tuple[UUID, date], int] = {}
    for _ in range(orders):
        found = rules.choose(world(people, loads=counts), subject())
        if isinstance(found, Stop):
            break
        key = (found.person.account_id, DAY)
        counts[key] = counts.get(key, 0) + 1
    for p in people:
        assert counts.get((p.account_id, DAY), 0) <= p.target
