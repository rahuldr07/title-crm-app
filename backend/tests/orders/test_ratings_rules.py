from dataclasses import replace
from decimal import Decimal
from typing import Any
from uuid import uuid7

from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.rules import RateFacts, Scores, Stage, StageStatus, Worked

SEARCHER, QC, OTHER = uuid7(), uuid7(), uuid7()


def facts(**changes: Any) -> RateFacts:
    base = RateFacts(
        "search_qc", QC, True, SEARCHER, StageStatus.IN_PROGRESS, None, QC, False, 5, 3, None
    )
    return replace(base, **changes)


def code(found: Refusal | None) -> tuple[RefusalKind, str] | None:
    return None if found is None else (found.kind, found.code)


def test_overall_is_the_decimal_mean_of_three_scores_half_up() -> None:
    assert rules.overall(Scores(5, 4, 4)) == Decimal("4.33")
    assert rules.overall(Scores(5, 5, 4)) == Decimal("4.67")
    assert rules.overall(Scores(1, 1, 2)) == Decimal("1.33")
    assert isinstance(rules.overall(Scores(3, 3, 3)), Decimal)


def test_a_score_at_the_line_is_a_defect() -> None:
    assert rules.is_defect(3, 3)
    assert not rules.is_defect(4, 3)
    assert rules.is_defect(3)
    assert not rules.is_defect(4)


def test_three_criteria_take_the_least() -> None:
    assert rules.score_of(Scores(5, 2, 4)) == 2


def test_a_score_outside_one_to_five_is_refused() -> None:
    refused = rules.check_score(6)
    assert refused is not None
    assert refused.code == "quality.score_range"
    assert rules.check_score(0) is not None
    assert rules.check_score(1) is None
    assert rules.check_score(5) is None


def test_the_lowest_criterion_is_named_only_below_five() -> None:
    assert rules.lowest(Scores(5, 5, 5)) is None
    assert rules.lowest(Scores(5, 3, 4)) == "completeness"
    assert rules.lowest(Scores(4, 4, 5)) == "accuracy"


def test_scores_outside_one_to_five_are_refused() -> None:
    assert rules.check_scores(Scores(0, 3, 3)) is not None
    assert rules.check_scores(Scores(3, 6, 3)) is not None
    assert rules.check_scores(Scores(1, 5, 3)) is None


def test_a_rating_needs_finished_work_and_an_open_qc_stage() -> None:
    assert rules.rate(facts()) is None
    assert code(rules.rate(facts(work_finished=False))) == (
        RefusalKind.CONFLICT,
        "quality.nothing_to_rate",
    )
    assert code(rules.rate(facts(checker_status=StageStatus.ASSIGNED))) == (
        RefusalKind.CONFLICT,
        "quality.qc_not_open",
    )
    assert code(rules.rate(facts(order_status="canceled"))) == (
        RefusalKind.CONFLICT,
        "orders.locked",
    )


def test_nobody_rates_their_own_work() -> None:
    assert code(rules.rate(facts(rater=SEARCHER))) == (
        RefusalKind.FORBIDDEN,
        "quality.self_rating",
    )


def test_after_the_qc_stage_finishes_only_its_finisher_may_revise() -> None:
    done = {"checker_status": StageStatus.FINISHED, "checker_finisher": QC}
    assert rules.rate(facts(**done)) is None
    assert code(rules.rate(facts(rater=OTHER, **done))) == (
        RefusalKind.FORBIDDEN,
        "quality.not_qc_finisher",
    )


def held(**changes: Any) -> dict[Stage, Worked]:
    return {Stage.SEARCH: replace(Worked(SEARCHER, SEARCHER, QC, QC), **changes)}


CHECKERS = (Stage.SEARCH_QC,)


def test_a_stage_counts_when_the_rating_pairs_the_finishers() -> None:
    assert rules.unrated(CHECKERS, frozenset(), None, held()) == []
    assert rules.unrated(CHECKERS, frozenset({Stage.SEARCH_QC}), QC, held()) == []


def test_a_stage_is_missing_without_a_rating_or_with_a_stale_or_self_one() -> None:
    assert rules.unrated(CHECKERS, frozenset(), None, {}) == [Stage.SEARCH]
    assert rules.unrated(CHECKERS, frozenset(), None, held(rater=None, rated=None)) == [
        Stage.SEARCH
    ]
    assert rules.unrated(CHECKERS, frozenset(), None, held(rated=OTHER)) == [Stage.SEARCH]
    assert rules.unrated(CHECKERS, frozenset(), None, held(rater=SEARCHER)) == [Stage.SEARCH]
    assert rules.unrated(CHECKERS, frozenset(), None, held(finisher=None)) == [Stage.SEARCH]


def test_the_person_finishing_the_qc_stage_must_be_the_rater() -> None:
    assert rules.unrated(CHECKERS, frozenset({Stage.SEARCH_QC}), OTHER, held()) == [Stage.SEARCH]
    assert rules.unrated(CHECKERS, frozenset(), None, held(checker_finisher=OTHER)) == [
        Stage.SEARCH
    ]


def test_a_missing_rating_is_a_conflict_that_names_the_stages() -> None:
    assert rules.rating_required([]) is None
    refused = rules.rating_required([Stage.SEARCH, Stage.TYPING])
    assert refused is not None
    assert (refused.kind, refused.code) == (RefusalKind.CONFLICT, "quality.rating_required")
    assert "search, typing" in refused.detail


def test_summary_averages_are_exact_decimals_and_empty_is_none() -> None:
    empty = rules.summarize(0, Scores(0, 0, 0), 0, 0)
    assert (empty.count, empty.overall, empty.score, empty.defect_rate) == (0, None, None, None)
    found = rules.summarize(3, Scores(11, 13, 12), 10, 2)
    assert found.accuracy == Decimal("3.67")
    assert found.completeness == Decimal("4.33")
    assert found.format == Decimal("4.00")
    assert found.overall == Decimal("4.00")
    assert found.score == Decimal("3.33")
    assert found.defect_rate == Decimal("66.67")


def test_while_qc_is_open_only_its_holder_rates_and_an_empty_qc_needs_rate_any() -> None:
    assert code(rules.rate(facts(rater=OTHER))) == (RefusalKind.FORBIDDEN, "quality.not_qc_holder")
    assert code(rules.rate(facts(rater=OTHER, checker_assignee=None))) == (
        RefusalKind.FORBIDDEN,
        "quality.not_qc_holder",
    )
    assert rules.rate(facts(rater=OTHER, rates_any=True, checker_assignee=None)) is None


def test_a_defect_needs_the_sentence_saying_what_was_wrong() -> None:
    refused = rules.rate(facts(score=3, threshold=3))
    assert refused == Refusal(
        RefusalKind.INVALID,
        "quality.defect_needs_note",
        "Say what was wrong, with the field and the page, before you pass a defect.",
    )
    assert code(rules.rate(facts(score=1, threshold=3, note=" "))) == (
        RefusalKind.INVALID,
        "quality.defect_needs_note",
    )
    assert rules.rate(facts(score=2, threshold=3, note="Vesting deed date, page 2")) is None
    assert rules.rate(facts(score=4, threshold=3)) is None
    assert code(rules.rate(facts(score=4, threshold=4))) == (
        RefusalKind.INVALID,
        "quality.defect_needs_note",
    )
    assert code(rules.rate(facts(score=0))) == (RefusalKind.INVALID, "quality.score_range")
