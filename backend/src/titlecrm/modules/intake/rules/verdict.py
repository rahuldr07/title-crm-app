from collections.abc import Mapping
from dataclasses import dataclass

from titlecrm.modules.intake.rules.merge import to_check

REASONS = (
    "kind",
    "client",
    "product",
    "county",
    "address",
    "to_check",
    "duplicate",
    "claude",
    "claude_disagreed",
    "several",
    "dmarc",
    "forwarded",
    "alias_unverified",
    "not_in_latest_reading",
    "touched",
)
ADDRESS = ("property_street", "property_city", "property_state")


@dataclass(frozen=True, slots=True)
class Judged:
    kind: str
    values: Mapping[str, object]
    readings: Mapping[str, Mapping[str, object]]
    alike: bool
    claude: str | None
    trusted: bool
    touched: bool
    forwarded: bool
    alias_unverified: bool
    not_in_latest_reading: bool


def verdict(judged: Judged) -> list[str]:
    values = judged.values
    held = {
        "kind": judged.kind != "new_order",
        "client": not values.get("client_id"),
        "product": not values.get("product_id"),
        "county": not values.get("county_id"),
        "address": not all(values.get(name) for name in ADDRESS),
        "to_check": bool(to_check(judged.readings)),
        "duplicate": judged.alike,
        "claude": judged.claude is None,
        "claude_disagreed": judged.claude == "disagreed",
        "several": judged.claude == "several",
        "dmarc": not judged.trusted,
        "forwarded": judged.forwarded,
        "alias_unverified": judged.alias_unverified,
        "not_in_latest_reading": judged.not_in_latest_reading,
        "touched": judged.touched,
    }
    return [name for name in REASONS if held[name]]
