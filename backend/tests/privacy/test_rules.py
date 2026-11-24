from dataclasses import replace
from datetime import date
from typing import Any
from uuid import uuid7

import pytest

from titlecrm.modules.privacy import rules
from titlecrm.modules.privacy.rules import (
    ErasureFacts,
    Kind,
    RequestKind,
)

TODAY = date(2026, 10, 14)


def facts(**changes: Any) -> ErasureFacts:
    return replace(
        ErasureFacts(
            has_staff=True,
            employment_status="left",
            left_on=date(2025, 1, 31),
            has_pay=True,
            has_account=True,
            account_active=False,
        ),
        **changes,
    )


@pytest.mark.parametrize("kind", [Kind.SECURITY_EVENTS, Kind.AUDIT_LOG])
def test_the_logs_are_kept_at_least_thirteen_months(kind: Kind) -> None:
    assert rules.keep_refusal(kind, 396) is not None
    assert rules.keep_refusal(kind, 397) is None
    assert rules.keep_days(kind, None) == 397


def test_every_kind_has_a_default_at_or_above_its_minimum() -> None:
    for kind in Kind:
        policy = rules.POLICIES[kind]
        assert rules.keep_refusal(kind, policy.default_days) is None
        assert rules.keep_refusal(kind, policy.minimum_days - 1) is not None


def test_a_retention_period_has_a_ceiling() -> None:
    assert rules.keep_refusal(Kind.AUTH_EMAILS, 3651) is not None


def test_the_duty_ends_eight_years_after_leaving_and_handles_a_missing_leap_day() -> None:
    assert rules.duty_ends(date(2025, 1, 31)) == date(2033, 1, 31)
    assert rules.duty_ends(date(2092, 2, 29)) == date(2100, 2, 28)
    assert rules.duty_ends(None) is None


def test_someone_still_employed_keeps_every_part_and_nothing_is_anonymised() -> None:
    plan = rules.plan_erasure(
        facts(employment_status="active", left_on=None, account_active=True), TODAY
    )
    assert plan.anonymise == ()
    parts = {item.part for item in plan.kept}
    assert {rules.CONTACT_DETAILS, rules.EMPLOYMENT_RECORD, rules.PAY_RECORDS} <= parts
    assert all(item.reason for item in plan.kept)


def test_a_leaver_within_the_duty_loses_contact_details_but_keeps_payroll_records() -> None:
    plan = rules.plan_erasure(facts(), TODAY)
    assert plan.anonymise == (rules.CONTACT_DETAILS, rules.SIGN_IN_ACCOUNT, rules.CHAT_MESSAGES)
    kept = {item.part: item for item in plan.kept}
    assert kept[rules.PAY_RECORDS].until == date(2033, 1, 31)
    assert "2033-01-31" in kept[rules.EMPLOYMENT_RECORD].reason


def test_after_the_duty_everything_personal_is_anonymised() -> None:
    plan = rules.plan_erasure(facts(left_on=date(2015, 3, 1)), TODAY)
    assert set(plan.anonymise) == {
        rules.CONTACT_DETAILS,
        rules.EMPLOYMENT_RECORD,
        rules.PAY_RECORDS,
        rules.SIGN_IN_ACCOUNT,
        rules.CHAT_MESSAGES,
    }
    assert {item.part for item in plan.kept} == {
        rules.WORK_HISTORY,
        rules.CHANGE_AND_SECURITY_LOGS,
    }


def test_an_account_with_no_staff_record_is_anonymised_once_disabled() -> None:
    gone = rules.plan_erasure(facts(has_staff=False, employment_status=None, has_pay=False), TODAY)
    assert gone.anonymise == (rules.SIGN_IN_ACCOUNT, rules.CHAT_MESSAGES)
    live = rules.plan_erasure(
        facts(has_staff=False, employment_status=None, has_pay=False, account_active=True), TODAY
    )
    assert live.anonymise == ()
    assert any(item.part == rules.SIGN_IN_ACCOUNT for item in live.kept)


def test_changes_belong_to_corrections_only() -> None:
    assert rules.request_refusal(RequestKind.CORRECTION, None) is not None
    assert rules.request_refusal(RequestKind.CORRECTION, {}) is not None
    assert rules.request_refusal(RequestKind.CORRECTION, {"full_name": None}) is not None
    assert rules.request_refusal(RequestKind.CORRECTION, {"full_name": "A"}) is None
    assert rules.request_refusal(RequestKind.ACCESS, {"full_name": "A"}) is not None
    assert rules.request_refusal(RequestKind.ERASURE, None) is None


def test_nobody_processes_a_change_to_their_own_data() -> None:
    mine, theirs = uuid7(), uuid7()
    assert rules.processor_refusal(RequestKind.ERASURE, mine, mine) is not None
    assert rules.processor_refusal(RequestKind.ERASURE, mine, theirs) is None
    assert rules.processor_refusal(RequestKind.ACCESS, mine, mine) is None
