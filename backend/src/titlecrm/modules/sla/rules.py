from dataclasses import dataclass
from uuid import UUID

from titlecrm.core.refusal import Refusal, RefusalKind


@dataclass(frozen=True, slots=True)
class Promise:
    id: UUID
    client_id: UUID | None
    product_id: UUID | None
    promise_hours: int


def specificity(rule: Promise, client_id: UUID, product_id: UUID) -> int | None:
    if rule.client_id not in (None, client_id) or rule.product_id not in (None, product_id):
        return None
    return (2 if rule.client_id is not None else 0) + (1 if rule.product_id is not None else 0)


def promise_for(rules: list[Promise], client_id: UUID, product_id: UUID) -> Promise | Refusal:
    best: int | None = None
    chosen: Promise | None = None
    for rule in rules:
        rank = specificity(rule, client_id, product_id)
        if rank is not None and (best is None or rank > best):
            best, chosen = rank, rule
    if chosen is None:
        return Refusal(
            RefusalKind.NOT_FOUND,
            "sla.no_promise",
            "No promise rule covers this client and product.",
        )
    return chosen
