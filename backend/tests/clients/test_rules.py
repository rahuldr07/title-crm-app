from datetime import date
from decimal import Decimal
from uuid import UUID, uuid7

from titlecrm.core.refusal import Refusal
from titlecrm.modules.clients.rules import Card, Tier, price_for, rate_for

CLIENT = uuid7()
PRODUCT = uuid7()
OTHER = uuid7()


def card(
    client: UUID | None, product: UUID | None, day: date, amount: str, priority: str = "4.00"
) -> Card:
    return Card(uuid7(), client, product, day, Decimal(amount), Decimal(priority), Decimal("9.00"))


def test_the_most_specific_card_wins_over_a_later_general_one() -> None:
    specific = card(CLIENT, PRODUCT, date(2026, 1, 1), "30.00")
    general = card(None, None, date(2026, 6, 1), "25.00")
    assert rate_for([general, specific], CLIENT, PRODUCT, date(2026, 7, 1)) == specific


def test_specificity_runs_client_product_then_client_then_product_then_any() -> None:
    day = date(2026, 1, 1)
    both = card(CLIENT, PRODUCT, day, "1.00")
    client_only = card(CLIENT, None, day, "2.00")
    product_only = card(None, PRODUCT, day, "3.00")
    anything = card(None, None, day, "4.00")
    ordered = [anything, product_only, client_only, both]
    for expected in (both, client_only, product_only, anything):
        assert rate_for(ordered, CLIENT, PRODUCT, day) == expected
        ordered.remove(expected)


def test_the_latest_effective_card_not_after_the_day_is_chosen() -> None:
    old = card(CLIENT, PRODUCT, date(2026, 1, 1), "20.00")
    new = card(CLIENT, PRODUCT, date(2026, 5, 1), "22.00")
    future = card(CLIENT, PRODUCT, date(2026, 9, 1), "24.00")
    cards = [future, old, new]
    assert rate_for(cards, CLIENT, PRODUCT, date(2026, 4, 30)) == old
    assert rate_for(cards, CLIENT, PRODUCT, date(2026, 5, 1)) == new
    assert rate_for(cards, CLIENT, PRODUCT, date(2026, 12, 31)) == future


def test_cards_for_other_clients_or_products_never_match() -> None:
    day = date(2026, 1, 1)
    cards = [card(OTHER, PRODUCT, day, "1.00"), card(CLIENT, OTHER, day, "2.00")]
    assert isinstance(rate_for(cards, CLIENT, PRODUCT, day), Refusal)


def test_no_card_before_its_first_day_is_a_refusal() -> None:
    found = rate_for(
        [card(None, None, date(2026, 5, 1), "9.00")], CLIENT, PRODUCT, date(2026, 4, 1)
    )
    assert isinstance(found, Refusal)
    assert found.code == "clients.no_rate"


def test_tier_prices_add_the_surcharge_and_round_to_cents() -> None:
    found = card(None, None, date(2026, 1, 1), "29.00", "4.005")
    assert price_for(found, Tier.STANDARD) == Decimal("29.00")
    assert price_for(found, Tier.PRIORITY) == Decimal("33.01")
    assert price_for(found, Tier.RUSH) == Decimal("38.00")
