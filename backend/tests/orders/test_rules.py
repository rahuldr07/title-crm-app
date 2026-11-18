from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid7

import pytest

from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.orders import rules, schemas
from titlecrm.modules.orders.rules import (
    Change,
    Mover,
    NewOrder,
    OrderState,
    Seen,
    Stage,
    Standing,
    Status,
    Tier,
    TierTerms,
    WaitRule,
)

NOW = datetime(2026, 10, 7, 12, 0, tzinfo=UTC)
DUE = NOW + timedelta(hours=24)
NO_TERMS = TierTerms(None, None, None)

MAIN = ["search", "wip", "search_qc", "typing", "typing_qc", "rts", "upload"]
EXCEPTIONS = ["doc_req", "hold", "fee_approval", "eff_date", "clarification"]
QUIET = "quiet"
NONE: frozenset[Stage] = frozenset()


def statuses() -> tuple[Status, ...]:
    found = [Status(code, "main", i, False, False, False) for i, code in enumerate(MAIN, 1)]
    found += [
        Status(code, "exception", len(MAIN) + i, True, True, False)
        for i, code in enumerate(EXCEPTIONS, 1)
    ]
    found += [Status(QUIET, "exception", 20, False, True, False)]
    found += [
        Status("sent", "terminal", 13, False, False, True),
        Status("canceled", "terminal", 14, False, True, True),
    ]
    return tuple(found)


STATUSES = statuses()


def state(
    status: str = "search",
    resume: str | None = None,
    paused: datetime | None = None,
    version: int = 3,
) -> OrderState:
    return OrderState(status, resume, paused, DUE, version)


def seen(
    expected: str = "search",
    to: str | None = None,
    reason: str | None = None,
    version: int = 3,
    note: str | None = None,
) -> Seen:
    return Seen(expected, version, to, reason, note)


def change(result: Change | Refusal) -> Change:
    assert isinstance(result, Change), result
    return result


def refusal(result: object) -> tuple[RefusalKind, str]:
    assert isinstance(result, Refusal), result
    return result.kind, result.code


def draft(
    tier: Tier,
    *,
    fee: str = "30.00",
    received_at: datetime = NOW,
    known: tuple[Status, ...] = STATUSES,
    may_backdate: bool = False,
) -> NewOrder:
    return NewOrder(
        tier, 24, NO_TERMS, Decimal("30.00"), Decimal(fee), received_at, known, may_backdate
    )


@pytest.mark.parametrize(
    ("base", "tier", "terms", "expected"),
    [
        (24, Tier.STANDARD, NO_TERMS, 24),
        (24, Tier.PRIORITY, NO_TERMS, 12),
        (24, Tier.RUSH, NO_TERMS, 6),
        (8, Tier.RUSH, NO_TERMS, 4),
        (8, Tier.PRIORITY, NO_TERMS, 4),
        (3, Tier.RUSH, NO_TERMS, 3),
        (3, Tier.PRIORITY, NO_TERMS, 3),
        (1, Tier.RUSH, NO_TERMS, 1),
        (5, Tier.PRIORITY, NO_TERMS, 4),
        (5, Tier.RUSH, NO_TERMS, 4),
        (36, Tier.RUSH, NO_TERMS, 9),
        (24, Tier.PRIORITY, TierTerms(3, None, None), 8),
        (24, Tier.RUSH, TierTerms(None, 8, None), 4),
        (24, Tier.RUSH, TierTerms(None, 12, 6), 6),
        (48, Tier.RUSH, TierTerms(2, 1, None), 24),
        (48, Tier.RUSH, TierTerms(4, 2, None), 12),
        (12, Tier.RUSH, TierTerms(None, None, 8), 8),
        (12, Tier.PRIORITY, TierTerms(None, None, 8), 6),
        (12, Tier.STANDARD, TierTerms(None, None, 8), 12),
        (6, Tier.RUSH, TierTerms(None, None, 8), 6),
        (24, Tier.RUSH, TierTerms(None, None, 20), 20),
    ],
)
def test_tiers_halve_and_quarter_never_below_four_hours_or_slower_than_standard(
    base: int, tier: Tier, terms: TierTerms, expected: int
) -> None:
    assert rules.tier_hours(base, tier, terms) == expected


@pytest.mark.parametrize("base", range(1, 80))
def test_a_faster_tier_is_never_slower_than_a_slower_one(base: int) -> None:
    standard = rules.tier_hours(base, Tier.STANDARD, NO_TERMS)
    priority = rules.tier_hours(base, Tier.PRIORITY, NO_TERMS)
    rush = rules.tier_hours(base, Tier.RUSH, NO_TERMS)
    assert rush <= priority <= standard
    assert rush >= min(base, rules.MINIMUM_HOURS)


@pytest.mark.parametrize("base", range(1, 60))
@pytest.mark.parametrize("minimum", [None, 1, 4, 8, 30])
@pytest.mark.parametrize("divisors", [(None, None), (2, 4), (3, 12), (1, 1)])
def test_the_clients_rush_minimum_holds_after_every_clamp_and_tiers_stay_ordered(
    base: int, minimum: int | None, divisors: tuple[int | None, int | None]
) -> None:
    terms = TierTerms(divisors[0], divisors[1], minimum)
    standard = rules.tier_hours(base, Tier.STANDARD, terms)
    priority = rules.tier_hours(base, Tier.PRIORITY, terms)
    rush = rules.tier_hours(base, Tier.RUSH, terms)
    assert priority <= standard
    assert rush <= standard
    assert rush >= min(base, minimum or rules.MINIMUM_HOURS)
    if minimum is None:
        assert rush <= priority


def test_a_new_order_starts_on_the_first_main_status_with_a_due_time() -> None:
    plan = rules.plan_new_order(draft(Tier.RUSH), NOW)
    assert isinstance(plan, rules.NewOrderPlan)
    assert (plan.status, plan.turnaround_hours) == ("search", 6)


def test_the_fee_keeps_the_surcharge_apart_from_the_base() -> None:
    plan = rules.plan_new_order(draft(Tier.PRIORITY, fee="34.00"), NOW)
    assert isinstance(plan, rules.NewOrderPlan)
    assert (plan.base_price, plan.surcharge, plan.fee) == (
        Decimal("30.00"),
        Decimal("4.00"),
        Decimal("34.00"),
    )


def test_a_fee_below_the_card_or_a_future_receipt_is_refused() -> None:
    low = rules.plan_new_order(draft(Tier.STANDARD, fee="10.00"), NOW)
    future = rules.plan_new_order(draft(Tier.STANDARD, received_at=NOW + timedelta(hours=2)), NOW)
    empty = rules.plan_new_order(draft(Tier.STANDARD, known=()), NOW)
    assert refusal(low) == (RefusalKind.INVALID, "orders.fee_below_rate")
    assert refusal(future) == (RefusalKind.INVALID, "orders.received_in_future")
    assert refusal(empty) == (RefusalKind.INVALID, "orders.no_first_status")


def test_receipt_more_than_a_week_back_needs_the_backdate_right() -> None:
    old = NOW - timedelta(days=7, minutes=1)
    refused = rules.plan_new_order(draft(Tier.STANDARD, received_at=old), NOW)
    assert refusal(refused) == (RefusalKind.INVALID, "orders.received_too_far_back")
    edge = NOW - timedelta(days=7)
    assert isinstance(
        rules.plan_new_order(draft(Tier.STANDARD, received_at=edge), NOW), rules.NewOrderPlan
    )
    allowed = rules.plan_new_order(draft(Tier.STANDARD, received_at=old, may_backdate=True), NOW)
    assert isinstance(allowed, rules.NewOrderPlan)


def test_receipt_before_the_year_2000_is_refused_even_with_the_backdate_right() -> None:
    for year in (1, 1999):
        early = datetime(year, 1, 1, tzinfo=UTC)
        refused = rules.plan_new_order(
            draft(Tier.STANDARD, received_at=early, may_backdate=True), NOW
        )
        assert refusal(refused) == (RefusalKind.INVALID, "orders.received_before_2000")
        assert rules.check_received(early, NOW, True) is not None


def test_the_pipeline_moves_forward_back_and_into_exceptions() -> None:
    targets = rules.allowed_targets(state("wip"), STATUSES)
    assert targets[:2] == ["search_qc", "search"]
    assert rules.allowed_targets(state("rts"), STATUSES)[:5] == [
        "upload",
        "typing_qc",
        "typing",
        "search_qc",
        "wip",
    ]
    assert set(targets[2:]) == {*EXCEPTIONS, QUIET}
    assert rules.allowed_targets(state("upload"), STATUSES)[0] == "sent"
    assert "search" not in rules.allowed_targets(state("search"), STATUSES)


def test_an_exception_returns_to_where_it_came_from_or_goes_to_another_exception() -> None:
    held = state("hold", resume="typing", paused=NOW)
    targets = rules.allowed_targets(held, STATUSES)
    assert targets[0] == "typing"
    assert "hold" not in targets
    assert "doc_req" in targets
    assert "sent" not in targets


def test_terminal_orders_have_no_moves() -> None:
    assert rules.allowed_targets(state("sent"), STATUSES) == []
    assert rules.allowed_targets(state("canceled"), STATUSES) == []


def test_the_transition_table_has_no_dead_end_for_an_open_status() -> None:
    for status in STATUSES:
        if status.kind == "terminal":
            continue
        resume = "search" if status.kind == "exception" else None
        assert rules.allowed_targets(state(status.code, resume=resume), STATUSES)


def test_leaving_a_stage_forward_finishes_it() -> None:
    result = change(rules.move(state("search_qc"), STATUSES, seen("search_qc", "typing"), NOW))
    assert result.status == "typing"
    assert result.finish_stages == (Stage.SEARCH_QC,)
    assert result.start_stage is Stage.TYPING


def test_wip_means_search_started_so_it_does_not_finish_search() -> None:
    result = change(rules.move(state("search"), STATUSES, seen("search", "wip"), NOW))
    assert (result.finish_stages, result.reopen_stages) == ((), ())
    assert result.start_stage is Stage.SEARCH
    qc = change(rules.move(state("wip"), STATUSES, seen("wip", "search_qc"), NOW))
    assert (qc.finish_stages, qc.start_stage) == ((Stage.SEARCH,), Stage.SEARCH_QC)


def test_upload_means_rts_uploading_so_it_does_not_finish_rts_and_sent_does() -> None:
    result = change(rules.move(state("rts"), STATUSES, seen("rts", "upload"), NOW))
    assert (result.finish_stages, result.reopen_stages) == ((), ())
    assert result.start_stage is Stage.RTS
    sent = change(rules.move(state("upload"), STATUSES, seen("upload", "sent"), NOW))
    assert sent.finish_stages == tuple(Stage)


def test_a_move_inside_one_stage_neither_finishes_nor_reopens_it() -> None:
    back = change(rules.move(state("wip"), STATUSES, seen("wip", "search"), NOW))
    assert (back.finish_stages, back.reopen_stages) == ((), ())
    assert back.start_stage is Stage.SEARCH
    upload_back = change(rules.move(state("upload"), STATUSES, seen("upload", "rts"), NOW))
    assert (upload_back.finish_stages, upload_back.reopen_stages) == ((), ())


def test_going_back_from_a_later_stage_into_wip_reopens_search() -> None:
    result = change(rules.move(state("search_qc"), STATUSES, seen("search_qc", "wip"), NOW))
    assert result.reopen_stages == tuple(Stage)
    assert result.start_stage is Stage.SEARCH


def test_a_backward_move_reopens_the_stages_from_there() -> None:
    result = change(rules.move(state("rts"), STATUSES, seen("rts", "typing"), NOW))
    assert result.reopen_stages == (Stage.TYPING, Stage.TYPING_QC, Stage.RTS)
    assert result.finish_stages == ()
    assert result.start_stage is Stage.TYPING


def test_sending_finishes_every_stage() -> None:
    result = change(rules.move(state("upload"), STATUSES, seen("upload", "sent"), NOW))
    assert result.finish_stages == tuple(Stage)
    assert result.status == "sent"


def test_a_stale_status_or_version_is_a_conflict_before_anything_else() -> None:
    assert refusal(rules.move(state("wip"), STATUSES, seen("search", "search_qc"), NOW)) == (
        RefusalKind.CONFLICT,
        "orders.status_changed",
    )
    assert refusal(
        rules.move(state("wip"), STATUSES, seen("wip", "search_qc", version=2), NOW)
    ) == (
        RefusalKind.CONFLICT,
        "orders.version_changed",
    )
    assert refusal(rules.cancel(state("wip"), STATUSES, seen("search", reason="x"))) == (
        RefusalKind.CONFLICT,
        "orders.status_changed",
    )


def test_an_exception_status_needs_a_reason() -> None:
    assert refusal(rules.move(state("wip"), STATUSES, seen("wip", "hold"), NOW)) == (
        RefusalKind.INVALID,
        "orders.reason_required",
    )
    assert refusal(rules.move(state("wip"), STATUSES, seen("wip", "hold", "  "), NOW)) == (
        RefusalKind.INVALID,
        "orders.reason_required",
    )
    assert change(rules.move(state("wip"), STATUSES, seen("wip", "hold", "Need docs"), NOW))


def test_illegal_destinations_are_refused() -> None:
    assert refusal(rules.move(state("search"), STATUSES, seen("search", "typing"), NOW)) == (
        RefusalKind.CONFLICT,
        "orders.move_not_allowed",
    )
    assert refusal(rules.move(state("search"), STATUSES, seen("search", "search"), NOW)) == (
        RefusalKind.INVALID,
        "orders.same_status",
    )
    assert refusal(rules.move(state("search"), STATUSES, seen("search", "nowhere"), NOW)) == (
        RefusalKind.INVALID,
        "orders.unknown_status",
    )
    assert refusal(rules.move(state("search"), STATUSES, seen("search", "canceled", "x"), NOW)) == (
        RefusalKind.INVALID,
        "orders.use_cancel",
    )


def test_sent_and_canceled_are_terminal_for_moves() -> None:
    for status in ("sent", "canceled"):
        result = rules.move(state(status), STATUSES, seen(status, "search"), NOW)
        assert refusal(result) == (RefusalKind.CONFLICT, "orders.locked")


def test_entering_an_exception_pauses_the_clock_and_remembers_where_to_return() -> None:
    result = change(rules.move(state("typing"), STATUSES, seen("typing", "hold", "Waiting"), NOW))
    assert (result.status, result.resume_status, result.paused_at) == ("hold", "typing", NOW)
    assert result.due_at == DUE
    assert (result.finish_stages, result.reopen_stages) == ((), ())


def test_moving_between_exceptions_keeps_the_original_pause_and_return_point() -> None:
    paused = NOW - timedelta(hours=2)
    held = state("hold", resume="typing", paused=paused)
    result = change(rules.move(held, STATUSES, seen("hold", "doc_req", "Docs"), NOW))
    assert (result.resume_status, result.paused_at, result.due_at) == ("typing", paused, DUE)


def test_leaving_an_exception_hands_the_pause_start_to_the_service_to_count() -> None:
    paused = NOW - timedelta(hours=5)
    held = state("hold", resume="typing", paused=paused)
    result = change(rules.move(held, STATUSES, seen("hold", "typing"), NOW))
    assert (result.status, result.paused_at, result.resume_status) == ("typing", None, None)
    assert result.due_at == DUE
    assert result.resumed_from == paused
    assert result.finish_stages == ()


def test_a_non_pausing_exception_still_remembers_where_to_return_and_starts_no_pause() -> None:
    result = change(rules.move(state("wip"), STATUSES, seen("wip", QUIET, "Why"), NOW))
    assert (result.status, result.resume_status, result.paused_at) == (QUIET, "wip", None)
    assert result.resumed_from is None
    held = state(QUIET, resume="wip")
    assert rules.allowed_targets(held, STATUSES)[0] == "wip"
    back = change(rules.move(held, STATUSES, seen(QUIET, "wip"), NOW))
    assert (back.status, back.resume_status, back.paused_at, back.resumed_from) == (
        "wip",
        None,
        None,
        None,
    )


def test_a_pausing_to_a_quiet_exception_ends_the_pause_and_keeps_the_way_back() -> None:
    paused = NOW - timedelta(hours=3)
    held = state("hold", resume="typing", paused=paused)
    result = change(rules.move(held, STATUSES, seen("hold", QUIET, "Quiet now"), NOW))
    assert (result.status, result.resume_status, result.paused_at) == (QUIET, "typing", None)
    assert result.resumed_from == paused


def test_a_quiet_to_a_pausing_exception_starts_the_pause_and_keeps_the_way_back() -> None:
    held = state(QUIET, resume="typing")
    result = change(rules.move(held, STATUSES, seen(QUIET, "hold", "Now stopped"), NOW))
    assert (result.status, result.resume_status, result.paused_at) == ("hold", "typing", NOW)
    assert result.resumed_from is None


def test_pausing_to_pausing_keeps_the_running_pause_and_the_way_back() -> None:
    paused = NOW - timedelta(hours=4)
    held = state("hold", resume="typing", paused=paused)
    result = change(rules.move(held, STATUSES, seen("hold", "doc_req", "Docs"), NOW))
    assert (result.resume_status, result.paused_at, result.resumed_from) == ("typing", paused, None)


def test_returning_to_the_main_chain_clears_the_way_back() -> None:
    held = state(QUIET, resume="wip")
    result = change(rules.move(held, STATUSES, seen(QUIET, "wip"), NOW))
    assert result.resume_status is None


def test_cancel_needs_a_reason_and_is_terminal() -> None:
    assert refusal(rules.cancel(state("wip"), STATUSES, seen("wip"))) == (
        RefusalKind.INVALID,
        "orders.reason_required",
    )
    result = change(rules.cancel(state("wip"), STATUSES, seen("wip", reason="Client withdrew")))
    assert (result.status, result.reason, result.paused_at) == ("canceled", "Client withdrew", None)
    assert result.resumed_from is None
    assert result.resume_status == "wip"
    assert refusal(rules.cancel(state("sent"), STATUSES, seen("sent", reason="x"))) == (
        RefusalKind.CONFLICT,
        "orders.locked",
    )
    assert refusal(rules.cancel(state("canceled"), STATUSES, seen("canceled", reason="x"))) == (
        RefusalKind.CONFLICT,
        "orders.locked",
    )


def test_cancel_works_from_an_exception_status() -> None:
    held = state("hold", resume="wip", paused=NOW)
    result = change(rules.cancel(held, STATUSES, seen("hold", reason="Dead file")))
    assert (result.status, result.resume_status, result.paused_at) == ("canceled", "wip", None)
    assert result.resumed_from == NOW


def test_only_a_sent_or_canceled_order_reopens_and_only_with_a_reason() -> None:
    assert refusal(rules.reopen(state("wip"), STATUSES, seen("wip", reason="x"))) == (
        RefusalKind.CONFLICT,
        "orders.not_sent",
    )
    assert refusal(rules.reopen(state("canceled", "typing"), STATUSES, seen("canceled"))) == (
        RefusalKind.INVALID,
        "orders.reason_required",
    )
    assert refusal(rules.reopen(state("sent"), STATUSES, seen("sent"))) == (
        RefusalKind.INVALID,
        "orders.reason_required",
    )


def test_reopening_returns_to_the_last_main_status_by_default() -> None:
    result = change(rules.reopen(state("sent"), STATUSES, seen("sent", reason="Wrong file")))
    assert result.status == "upload"
    assert result.reopen_stages == (Stage.RTS,)
    assert result.start_stage is Stage.RTS
    assert result.paused_at is None


def test_reopening_to_an_earlier_status_reopens_its_stages() -> None:
    result = change(
        rules.reopen(state("sent"), STATUSES, seen("sent", to="typing", reason="Re-type"))
    )
    assert result.status == "typing"
    assert result.reopen_stages == (Stage.TYPING, Stage.TYPING_QC, Stage.RTS)
    assert result.start_stage is Stage.TYPING
    assert refusal(rules.reopen(state("sent"), STATUSES, seen("sent", to="hold", reason="x"))) == (
        RefusalKind.INVALID,
        "orders.reopen_target",
    )


def test_a_canceled_order_comes_back_on_the_status_it_left_or_an_earlier_one() -> None:
    gone = replace(state("canceled", "typing"), number="ORD-00012")
    back = change(rules.reopen(gone, STATUSES, seen("canceled", reason="Client is back")))
    assert (back.status, back.resume_status, back.paused_at) == ("typing", None, None)
    assert back.reopen_stages == (Stage.TYPING, Stage.TYPING_QC, Stage.RTS)
    assert back.start_stage is Stage.TYPING
    earlier = change(rules.reopen(gone, STATUSES, seen("canceled", to="wip", reason="Re-search")))
    assert (earlier.status, earlier.start_stage) == ("wip", Stage.SEARCH)
    assert earlier.reopen_stages == rules.STAGE_ORDER
    for later in ("typing_qc", "rts", "upload"):
        forward = rules.reopen(gone, STATUSES, seen("canceled", to=later, reason="x"))
        assert refusal(forward) == (RefusalKind.CONFLICT, "orders.reopen_forward")
    assert isinstance(forward, Refusal)
    assert forward.detail.startswith("ORD-00012 was canceled on typing, so it comes back on")
    assert refusal(rules.reopen(gone, STATUSES, seen("canceled", to="hold", reason="x"))) == (
        RefusalKind.INVALID,
        "orders.reopen_target",
    )


def test_a_canceled_order_with_no_status_on_record_comes_back_only_at_the_start() -> None:
    gone = state("canceled")
    back = change(rules.reopen(gone, STATUSES, seen("canceled", reason="Client is back")))
    assert back.status == "search"
    assert refusal(rules.reopen(gone, STATUSES, seen("canceled", to="wip", reason="x"))) == (
        RefusalKind.CONFLICT,
        "orders.reopen_forward",
    )


def test_cancel_then_reopen_round_trips_through_a_held_order() -> None:
    held = state("hold", resume="search_qc", paused=NOW)
    gone = change(rules.cancel(held, STATUSES, seen("hold", reason="Dead file")))
    after = state(gone.status, gone.resume_status)
    back = change(rules.reopen(after, STATUSES, seen("canceled", reason="Alive again")))
    assert (back.status, back.start_stage) == ("search_qc", Stage.SEARCH_QC)


def test_a_canceled_order_is_not_done_and_a_sent_one_is() -> None:
    past = NOW - timedelta(hours=1)
    assert rules.standing("sent", None, past, NOW) is Standing.DONE
    assert rules.standing("canceled", None, past, NOW) is Standing.CANCELED
    assert rules.standing("wip", NOW, past, NOW) is Standing.PAUSED
    assert rules.standing("wip", None, past, NOW) is Standing.LATE
    assert rules.standing("wip", None, NOW + timedelta(hours=3), NOW) is Standing.SOON
    assert rules.standing("wip", None, NOW + timedelta(hours=9), NOW) is Standing.OPEN


def test_a_holder_moves_only_one_step_on_from_the_stage_they_hold() -> None:
    me, other = uuid7(), uuid7()
    known = statuses()
    at_wip = rules.OrderState("wip", None, None, NOW, 1)
    assert (
        rules.own_move(at_wip, known, (), Seen(at_wip.status, 1, "search_qc"), Mover(me, me, NONE))
        is None
    )
    for to in ("search", "typing"):
        refused = rules.own_move(at_wip, known, (), Seen(at_wip.status, 1, to), Mover(me, me, NONE))
        assert refused is not None
        assert refused.code == "orders.not_your_stage"
    held = rules.own_move(at_wip, known, (), Seen(at_wip.status, 1, "hold"), Mover(me, me, NONE))
    assert held is not None
    assert held.code == "orders.wait_not_at_stage"
    assert (
        rules.own_move(
            at_wip, known, (), Seen(at_wip.status, 1, "search_qc"), Mover(other, me, NONE)
        )
        is not None
    )
    assert (
        rules.own_move(
            at_wip, known, (), Seen(at_wip.status, 1, "search_qc"), Mover(None, me, NONE)
        )
        is not None
    )
    on_hold = rules.OrderState("hold", "wip", NOW, NOW, 1)
    assert (
        rules.own_move(on_hold, known, (), Seen(on_hold.status, 1, "wip"), Mover(me, me, NONE))
        is not None
    )


def test_a_holder_waiting_on_an_exception_is_told_which_status_holds_it_and_who_clears_it() -> None:
    me, other = uuid7(), uuid7()
    named = tuple(replace(s, name=s.code.replace("_", " ").title()) for s in statuses())
    on_hold = rules.OrderState("hold", "typing", NOW, NOW, 1, "ORD-00012")
    refused = rules.own_move(
        on_hold, named, (), Seen(on_hold.status, 1, "typing"), Mover(me, me, NONE)
    )
    assert refused == Refusal(
        RefusalKind.CONFLICT,
        "orders.waiting_on_status",
        "ORD-00012 is on Hold, so Typing waits until a lead or an admin takes it off Hold.",
    )
    unnamed = rules.own_move(
        on_hold, statuses(), (), Seen(on_hold.status, 1, "typing"), Mover(me, me, NONE)
    )
    assert unnamed is not None
    assert unnamed.detail.startswith("ORD-00012 is on hold, so typing waits")
    stranger = rules.own_move(
        on_hold, named, (), Seen(on_hold.status, 1, "typing"), Mover(other, me, NONE)
    )
    assert stranger is not None
    assert (stranger.kind, stranger.code) == (RefusalKind.FORBIDDEN, "orders.not_your_stage")


def test_a_qc_holder_sends_work_back_to_the_stage_it_checks_with_a_reason() -> None:
    me, other = uuid7(), uuid7()
    named = tuple(replace(s, name=s.code.replace("_", " ").title()) for s in statuses())
    at_qc = rules.OrderState("typing_qc", None, None, NOW, 1)
    back = Seen("typing_qc", 1, "typing", "Vesting deed date wrong, page 2")
    assert rules.own_move(at_qc, named, (), back, Mover(me, me, NONE)) is None
    assert rules.own_move(at_qc, named, (), replace(back, to="rts"), Mover(me, me, NONE)) is None
    blank = rules.own_move(at_qc, named, (), replace(back, reason="  "), Mover(me, me, NONE))
    assert blank == Refusal(
        RefusalKind.INVALID, "orders.reason_required", "Sending work back to Typing needs a reason."
    )
    for to in ("search_qc", "search"):
        refused = rules.own_move(at_qc, named, (), replace(back, to=to), Mover(me, me, NONE))
        assert refused is not None
        assert refused.code == "orders.not_your_stage"
    held = rules.own_move(at_qc, named, (), replace(back, to="hold"), Mover(me, me, NONE))
    assert held is not None
    assert held.code == "orders.wait_not_at_stage"
    stranger = rules.own_move(at_qc, named, (), back, Mover(other, me, NONE))
    assert stranger is not None
    assert stranger.code == "orders.not_your_stage"
    at_search_qc = rules.OrderState("search_qc", None, None, NOW, 1)
    for to in ("wip", "search"):
        assert (
            rules.own_move(at_search_qc, named, (), replace(back, to=to), Mover(me, me, NONE))
            is None
        )
    at_typing = rules.OrderState("typing", None, None, NOW, 1)
    refused = rules.own_move(
        at_typing, named, (), replace(back, to="search_qc"), Mover(me, me, NONE)
    )
    assert refused is not None
    assert refused.code == "orders.not_your_stage"


def test_only_a_move_into_an_earlier_stage_goes_back() -> None:
    known = statuses()
    assert rules.goes_back(known, "typing", "search_qc")
    assert rules.goes_back(known, "upload", "search")
    assert not rules.goes_back(known, "wip", "search")
    assert not rules.goes_back(known, "search_qc", "typing")
    assert not rules.goes_back(known, "hold", "search")
    assert not rules.goes_back(known, "typing", "hold")
    assert not rules.goes_back(known, "typing", None)


ME, OTHER = uuid7(), uuid7()
S = STATUSES
FIVE = ("hold", "doc_req", "clarification", "eff_date", "fee_approval")
SEED_WAITS = tuple(
    WaitRule(status, stage, "holder")
    for stage in (Stage.SEARCH, Stage.SEARCH_QC)
    for status in FIVE
)
S_RETIRED_HOLD = tuple(replace(s, retired=s.code == "hold") for s in S)


def at(status: str) -> OrderState:
    return state(status)


def waiting(status: str, resume: str) -> OrderState:
    return state(status, resume, NOW)


def holder_is_me() -> Mover:
    return Mover(ME, ME, NONE)


def someone_else() -> Mover:
    return Mover(OTHER, ME, NONE)


def own(
    found: OrderState,
    to: str,
    mover: Mover,
    waits: tuple[WaitRule, ...] = SEED_WAITS,
    known: tuple[Status, ...] = S,
) -> Refusal | None:
    return rules.own_move(
        found, known, waits, seen(found.status, to, "Waiting on the client"), mover
    )


def code_of(found: Refusal | None) -> str | None:
    return None if found is None else found.code


def test_seed_waits_are_the_owners_ten_holder_cells() -> None:
    assert len(SEED_WAITS) == 10
    assert {w.stage for w in SEED_WAITS} == {Stage.SEARCH, Stage.SEARCH_QC}


def test_search_holder_sets_any_of_the_five() -> None:
    for status in FIVE:
        assert own(at("search"), status, holder_is_me()) is None
        assert own(at("wip"), status, holder_is_me()) is None


def test_search_qc_holder_lifts_fee_approval() -> None:
    assert own(waiting("fee_approval", "search_qc"), "search_qc", holder_is_me()) is None


def test_holder_switches_doc_req_to_hold() -> None:
    assert own(waiting("doc_req", "search"), "hold", holder_is_me()) is None


def test_typing_holder_cannot_set_hold() -> None:
    refused = own(at("typing"), "hold", holder_is_me())
    assert refused == Refusal(
        RefusalKind.FORBIDDEN,
        "orders.wait_not_at_stage",
        "hold cannot be set at Typing; a lead or an admin can set it.",
    )


def test_a_holder_cannot_switch_into_a_status_the_stage_does_not_allow() -> None:
    only_hold = (
        WaitRule("hold", Stage.SEARCH, "holder"),
        WaitRule("doc_req", Stage.SEARCH, "holder"),
    )
    assert own(waiting("hold", "search"), "doc_req", holder_is_me(), only_hold) is None
    assert code_of(own(waiting("hold", "search"), "eff_date", holder_is_me(), only_hold)) == (
        "orders.wait_not_at_stage"
    )
    assert code_of(own(waiting("eff_date", "search"), "hold", holder_is_me(), only_hold)) == (
        "orders.waiting_on_status"
    )


def test_department_cell_lets_a_worker_of_the_stage_set_it() -> None:
    cell = (WaitRule("hold", Stage.TYPING, "department"),)
    worker = Mover(OTHER, ME, frozenset({Stage.TYPING}))
    assert own(at("typing"), "hold", worker, cell) is None
    assert own(waiting("hold", "typing"), "typing", worker, cell) is None


def test_a_department_that_only_sees_the_stage_cannot() -> None:
    cell = (WaitRule("hold", Stage.TYPING, "department"),)
    assert code_of(own(at("typing"), "hold", someone_else(), cell)) == "orders.wait_not_at_stage"
    elsewhere = Mover(OTHER, ME, frozenset({Stage.SEARCH}))
    assert code_of(own(at("typing"), "hold", elsewhere, cell)) == "orders.wait_not_at_stage"


def test_lifting_a_retired_status_is_allowed() -> None:
    on_hold = waiting("hold", "search")
    assert own(on_hold, "search", holder_is_me(), known=S_RETIRED_HOLD) is None
    lifted = change(rules.move(on_hold, S_RETIRED_HOLD, seen("hold", "search"), NOW))
    assert (lifted.status, lifted.resume_status) == ("search", None)


def test_a_retired_status_is_not_offered() -> None:
    assert "hold" not in rules.allowed_targets(at("search"), S_RETIRED_HOLD)
    assert "hold" in rules.allowed_targets(at("search"), S)


def test_entering_a_retired_status_is_refused_lead_included() -> None:
    refused = rules.move(at("search"), S_RETIRED_HOLD, seen(to="hold", reason="x"), NOW)
    assert refused == Refusal(
        RefusalKind.CONFLICT, "orders.status_retired", "hold is retired, so nobody can set it now."
    )


def test_non_holder_refused() -> None:
    assert code_of(own(at("search"), "hold", someone_else())) == "orders.not_your_stage"
    assert code_of(own(waiting("hold", "search"), "search", someone_else())) == (
        "orders.not_your_stage"
    )


def test_a_search_holder_off_their_stage_waits_for_a_lead_when_the_stage_has_no_cell() -> None:
    assert code_of(own(waiting("hold", "typing"), "typing", holder_is_me())) == (
        "orders.waiting_on_status"
    )


def test_the_published_event_kinds_are_kinds_the_orders_record() -> None:
    assert {kind.value for kind in schemas.EventKind} <= {kind.value for kind in rules.EventKind}
