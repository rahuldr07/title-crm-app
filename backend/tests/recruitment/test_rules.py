from titlecrm.modules.recruitment import rules
from titlecrm.modules.recruitment.rules import OpeningStatus, Stage


def test_the_pipeline_runs_in_order_and_ends_at_joined() -> None:
    walked = [Stage.APPLIED]
    while (after := rules.next_stage(walked[-1])) is not None:
        walked.append(after)
    assert [s.value for s in walked] == [
        "applied",
        "screened",
        "interview",
        "offer",
        "verification",
        "joined",
    ]
    assert rules.next_stage(Stage.REJECTED) is None


def test_advancing_into_joined_is_refused_because_joining_creates_the_staff_record() -> None:
    refusal = rules.advance(Stage.VERIFICATION, OpeningStatus.OPEN)
    assert isinstance(refusal, rules.Refusal)
    assert refusal.code == "recruitment.use_join"
    assert rules.advance(Stage.OFFER, OpeningStatus.OPEN) is Stage.VERIFICATION


def test_nothing_advances_on_a_closed_opening_or_from_the_end() -> None:
    closed = rules.advance(Stage.APPLIED, OpeningStatus.CLOSED)
    assert isinstance(closed, rules.Refusal)
    assert closed.code == "recruitment.opening_closed"
    ended = rules.advance(Stage.JOINED, OpeningStatus.OPEN)
    assert isinstance(ended, rules.Refusal)
    assert ended.code == "recruitment.no_next"


def code_of(found: rules.Refusal | None) -> str | None:
    return None if found is None else found.code


def test_only_a_verified_candidate_joins_and_only_into_a_free_seat() -> None:
    assert code_of(rules.check_join(Stage.OFFER, OpeningStatus.OPEN, 0, 1)) == (
        "recruitment.not_verified"
    )
    assert code_of(rules.check_join(Stage.JOINED, OpeningStatus.OPEN, 1, 2)) == (
        "recruitment.already_joined"
    )
    assert code_of(rules.check_join(Stage.VERIFICATION, OpeningStatus.OPEN, 1, 1)) == (
        "recruitment.no_seat"
    )
    assert code_of(rules.check_join(Stage.VERIFICATION, OpeningStatus.CLOSED, 0, 1)) == (
        "recruitment.no_seat"
    )
    assert rules.check_join(Stage.VERIFICATION, OpeningStatus.OPEN, 0, 1) is None


def test_rejecting_and_bringing_back() -> None:
    assert rules.check_reject(Stage.INTERVIEW) is None
    assert code_of(rules.check_reject(Stage.JOINED)) == "recruitment.cannot_reject"
    assert rules.check_reopen(Stage.REJECTED) is None
    assert code_of(rules.check_reopen(Stage.OFFER)) == "recruitment.not_rejected"


def test_moving_back_goes_one_stage_and_never_before_applied() -> None:
    assert rules.move_back(Stage.INTERVIEW) is Stage.SCREENED
    assert rules.move_back(Stage.VERIFICATION) is Stage.OFFER
    first = rules.move_back(Stage.APPLIED)
    assert isinstance(first, rules.Refusal)
    assert first.code == "recruitment.no_previous"
    for stage in (Stage.JOINED, Stage.REJECTED, Stage.WITHDRAWN):
        found = rules.move_back(stage)
        assert isinstance(found, rules.Refusal)
        assert found.code == "recruitment.cannot_move_back"


def test_withdrawing_needs_a_candidate_still_in_the_pipeline() -> None:
    assert rules.check_withdraw(Stage.OFFER) is None
    for stage in (Stage.JOINED, Stage.REJECTED, Stage.WITHDRAWN):
        assert code_of(rules.check_withdraw(stage)) == "recruitment.cannot_withdraw"
    assert code_of(rules.check_reject(Stage.WITHDRAWN)) == "recruitment.cannot_reject"


def test_a_closed_out_candidate_reopens_at_the_stage_they_left() -> None:
    assert rules.check_reopen(Stage.WITHDRAWN) is None
    assert rules.reopen_at(Stage.INTERVIEW) is Stage.INTERVIEW
    assert rules.reopen_at(None) is Stage.APPLIED
    stuck = rules.advance(Stage.WITHDRAWN, OpeningStatus.OPEN)
    assert isinstance(stuck, rules.Refusal)
    assert stuck.code == "recruitment.no_next"
