from uuid import UUID, uuid7

from titlecrm.core.refusal import Refusal
from titlecrm.modules.sla.rules import Promise, promise_for

CLIENT = uuid7()
PRODUCT = uuid7()
OTHER = uuid7()


def rule(client: UUID | None, product: UUID | None, hours: int) -> Promise:
    return Promise(uuid7(), client, product, hours)


def test_the_most_specific_rule_wins_in_rate_card_order() -> None:
    both = rule(CLIENT, PRODUCT, 12)
    client_only = rule(CLIENT, None, 18)
    product_only = rule(None, PRODUCT, 36)
    fallback = rule(None, None, 24)
    rules = [fallback, product_only, client_only, both]
    for expected in (both, client_only, product_only, fallback):
        assert promise_for(rules, CLIENT, PRODUCT) == expected
        rules.remove(expected)


def test_rules_for_others_do_not_apply_and_no_match_is_a_refusal() -> None:
    found = promise_for([rule(OTHER, PRODUCT, 6), rule(CLIENT, OTHER, 7)], CLIENT, PRODUCT)
    assert isinstance(found, Refusal)
    assert found.code == "sla.no_promise"
