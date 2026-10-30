import json
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated

import pytest
from pydantic import BaseModel, TypeAdapter, ValidationError

from titlecrm.core.schemas import Day, Instant, Money, MonthKey, NotBool


class Sample(BaseModel):
    fee: Money
    at: Instant
    on: Day
    month: MonthKey


def parse(**changes: object) -> Sample:
    wire = {"fee": "1.00", "at": "2026-09-25T10:00:00Z", "on": "2026-09-25", "month": "2026-04"}
    return Sample.model_validate_json(json.dumps(wire | changes))


def built(fee: Decimal) -> Sample:
    return Sample(
        fee=fee, at=datetime(2026, 9, 25, tzinfo=UTC), on=date(2026, 9, 25), month="2026-04"
    )


def test_valid_input_parses_and_serialises_in_wire_form() -> None:
    sample = parse(fee="13945.9", at="2026-09-25T10:00:00+05:30")
    assert sample.fee == Decimal("13945.90")
    assert sample.at == datetime(2026, 9, 25, 4, 30, tzinfo=UTC)
    assert sample.on == date(2026, 9, 25)
    assert sample.model_dump_json() == (
        '{"fee":"13945.90","at":"2026-09-25T04:30:00Z","on":"2026-09-25","month":"2026-04"}'
    )


@pytest.mark.parametrize(
    "fee",
    [
        13945.9,
        13945,
        "1.005",
        "1e3",
        " 1.00",
        "+1.00",
        "007.50",
        "1000000000000.00",
        "NaN",
        "1\u0662.00",
    ],
)
def test_money_accepts_only_a_fixed_point_string(fee: object) -> None:
    with pytest.raises(ValidationError):
        parse(fee=fee)


def test_money_accepts_the_largest_column_value() -> None:
    assert parse(fee="-999999999999.99").fee == Decimal("-999999999999.99")


def test_money_from_code_must_already_be_whole_cents() -> None:
    assert built(Decimal("2.50")).model_dump_json().startswith('{"fee":"2.50"')
    with pytest.raises(ValidationError):
        built(Decimal("2.505"))


@pytest.mark.parametrize("fee", ["-0", "-0.00"])
def test_negative_zero_money_prints_as_zero(fee: str) -> None:
    assert parse(fee=fee).model_dump_json().startswith('{"fee":"0.00"')


@pytest.mark.parametrize(
    "change",
    [
        {"at": "2026-09-25T10:00:00"},
        {"at": 1790000000},
        {"on": "2026-09-25T00:00:00"},
        {"on": 20356},
        {"month": "2026-4"},
        {"month": "2026-13"},
        {"month": "\u0662\u0660\u0662\u0666-04"},
    ],
)
def test_times_and_dates_accept_only_their_iso_form(change: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        parse(**change)


def test_money_is_a_string_in_the_contract() -> None:
    schema = Sample.model_json_schema()["properties"]["fee"]
    assert schema["type"] == "string"
    assert schema["pattern"].startswith("^-?")


@pytest.mark.parametrize("month", ["0000-05", "1899-12", "2201-01"])
def test_a_month_outside_the_supported_years_is_refused(month: str) -> None:
    with pytest.raises(ValidationError):
        parse(month=month)


def test_a_whole_number_refuses_true_false_and_text_but_takes_a_whole_float() -> None:
    Whole = TypeAdapter(Annotated[int, NotBool])
    for wrong in (True, "4"):
        with pytest.raises(ValidationError):
            Whole.validate_python(wrong)
    assert Whole.validate_python(59.0) == 59
