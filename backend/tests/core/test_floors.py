import inspect
from uuid import uuid7

from titlecrm.core import floors
from titlecrm.core.refusal import Refusal, RefusalKind


def code(refusal: Refusal | None) -> tuple[RefusalKind, str] | None:
    return None if refusal is None else (refusal.kind, refusal.code)


def test_there_are_exactly_four_hard_floors() -> None:
    public = {
        name
        for name, function in inspect.getmembers(floors, inspect.isfunction)
        if function.__module__ == floors.__name__ and not name.startswith("_")
    }
    assert public == {"hard_block", "own_box", "own_request", "own_work"}


def test_deciding_your_own_request_is_refused() -> None:
    me, other, third = uuid7(), uuid7(), uuid7()
    refused = (RefusalKind.FORBIDDEN, "permissions.own_request")
    assert code(floors.own_request(me, [me])) == refused
    assert code(floors.own_request(me, (other, me))) == refused
    assert floors.own_request(me, {other, third}) is None


def test_counting_your_own_box_is_refused() -> None:
    me, other = uuid7(), uuid7()
    assert code(floors.own_box(me, me)) == (RefusalKind.FORBIDDEN, "permissions.own_box")
    assert floors.own_box(me, other) is None


def test_approving_your_own_work_is_refused() -> None:
    me, other = uuid7(), uuid7()
    assert code(floors.own_work(me, [other, me])) == (RefusalKind.FORBIDDEN, "permissions.own_work")
    assert floors.own_work(me, [other]) is None


def test_a_hard_block_cannot_be_overridden_and_no_block_passes() -> None:
    refusal = floors.hard_block(["Same department", "Self-review"])
    assert code(refusal) == (RefusalKind.FORBIDDEN, "permissions.hard_block")
    assert refusal is not None
    assert refusal.detail.startswith("Same department blocks this")
    assert floors.hard_block([]) is None
