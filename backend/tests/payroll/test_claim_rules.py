from datetime import date
from uuid import uuid7

from titlecrm.modules.payroll.rules import claims
from titlecrm.modules.payroll.rules.claims import ClaimStatus
from titlecrm.modules.payroll.rules.runs import RunStatus

DRAFT, APPROVED, PUBLISHED = RunStatus.DRAFT, RunStatus.APPROVED, RunStatus.PUBLISHED


def test_a_claim_goes_to_the_first_pay_month_still_open() -> None:
    today = date(2026, 11, 3)
    assert claims.claim_month(today, {}) == "2026-11"
    assert claims.claim_month(today, {"2026-10": DRAFT}) == "2026-10"
    assert claims.claim_month(today, {"2026-10": APPROVED}) == "2026-11"
    assert claims.claim_month(today, {"2026-11": APPROVED, "2026-10": PUBLISHED}) == "2026-12"
    assert claims.claim_month(date(2026, 12, 31), {"2026-12": PUBLISHED}) == "2027-01"
    assert claims.claim_month(today, {"2026-12": DRAFT}) == "2026-11"


def test_a_claim_is_decided_once_by_someone_else_while_its_month_is_open() -> None:
    me, other = uuid7(), uuid7()
    waiting = ClaimStatus.WAITING

    def code(found: claims.Refusal | None) -> str | None:
        return None if found is None else found.code

    assert claims.check_decide([other], [me], waiting, DRAFT, "2026-10") is None
    assert claims.check_decide([other], [me], waiting, None, "2026-11") is None
    assert code(claims.check_decide([me], [me], waiting, DRAFT, "2026-10")) == (
        "permissions.own_request"
    )
    assert code(claims.check_decide([other], [me], ClaimStatus.APPROVED, DRAFT, "2026-10")) == (
        "payroll.claim_decided"
    )
    for closed in (APPROVED, PUBLISHED):
        found = claims.check_decide([other], [me], waiting, closed, "2026-10")
        assert code(found) == "payroll.claim_month_closed"
        assert found is not None
        assert "2026-10" in found.detail
