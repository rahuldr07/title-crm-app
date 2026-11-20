from datetime import UTC, datetime, timedelta
from uuid import uuid7

from titlecrm.core.refusal import RefusalKind
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.rules import Change, Placement

NOW = datetime(2026, 11, 6, 10, tzinfo=UTC)


def test_impact_sorts_each_change_into_gain_loss_or_narrowing() -> None:
    who = uuid7()
    found = rules.impact(
        {who: {"orders.view": "company", "leave.approve": "department", "pay.view": "company"}},
        {who: {"orders.view": "department", "leave.approve": "company", "leads.view": "own"}},
    )
    assert [(c.permission, c.before, c.after) for c in found.gained] == [
        ("leads.view", None, "own"),
        ("leave.approve", "department", "company"),
    ]
    assert [(c.permission, c.before) for c in found.lost] == [("pay.view", "company")]
    assert [(c.permission, c.after) for c in found.narrowed] == [("orders.view", "department")]


def test_reach_compares_permission_and_scope_both_ways() -> None:
    who = uuid7()
    held = {"orders.view": "department", "leave.approve": "company"}
    widen = Change(who, "orders.view", "department", "company")
    take = Change(who, "leave.approve", "company", None)
    narrow = Change(who, "orders.view", "company", "department")
    assert rules.check_reach(held, [take], {}) is None
    refusal = rules.check_reach(held, [widen, narrow, take], {})
    assert refusal is not None
    assert (refusal.kind, refusal.code) == (RefusalKind.FORBIDDEN, "permissions.beyond_own")
    assert "orders.view" in refusal.detail
    assert rules.check_reach(None, [widen], {}) is None


def test_the_default_roles_grants_are_exempt() -> None:
    who = uuid7()
    exempt = {"orders.view": "own", "orders.work": "own"}
    assert rules.check_reach({}, [Change(who, "orders.work", None, "own")], exempt) is None
    refusal = rules.check_reach({}, [Change(who, "orders.view", None, "company")], exempt)
    assert refusal is not None


def test_the_last_owner_floor() -> None:
    assert rules.check_owners(1, 1) is None
    assert rules.check_owners(2, 1) is None
    assert rules.check_owners(0, 0) is None
    refusal = rules.check_owners(1, 0)
    assert refusal is not None
    assert (refusal.kind, refusal.code) == (RefusalKind.CONFLICT, "permissions.last_owner")


def test_a_second_role_is_never_the_owner_the_job_role_or_already_over() -> None:
    owner, job, cover = uuid7(), uuid7(), uuid7()

    def code(second: object, ends_at: datetime | None) -> str | None:
        found = rules.check_second(
            Placement(job, second if isinstance(second, type(job)) else None, ends_at), owner, NOW
        )
        return None if found is None else found.code

    assert code(cover, NOW + timedelta(days=1)) is None
    assert code(cover, None) is None
    assert code(None, None) is None
    assert code(owner, None) == "permissions.owner_second"
    assert code(job, None) == "permissions.same_role"
    assert code(cover, NOW) == "permissions.ends_in_past"
    assert code(None, NOW + timedelta(days=1)) == "permissions.end_without_role"


def test_seeing_every_order_covers_handing_out_read_only_access_to_every_order() -> None:
    who = uuid7()
    give = Change(who, "orders.read_all", None, "company")
    assert rules.check_reach({"orders.view": "company"}, [give], {}) is None
    assert rules.check_reach({"orders.view": "department"}, [give], {}) is not None
    assert rules.check_reach({"orders.view": "own"}, [give], {}) is not None
