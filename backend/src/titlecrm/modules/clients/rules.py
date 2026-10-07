from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from titlecrm.core.money import USD_CENTS
from titlecrm.core.refusal import Refusal, RefusalKind


class Tier(StrEnum):
    STANDARD = "standard"
    PRIORITY = "priority"
    RUSH = "rush"


@dataclass(frozen=True, slots=True)
class Card:
    id: UUID
    client_id: UUID | None
    product_id: UUID | None
    effective_from: date
    amount: Decimal
    priority_surcharge: Decimal
    rush_surcharge: Decimal


def specificity(card: Card, client_id: UUID, product_id: UUID) -> int | None:
    if card.client_id not in (None, client_id) or card.product_id not in (None, product_id):
        return None
    return (2 if card.client_id is not None else 0) + (1 if card.product_id is not None else 0)


def rate_for(cards: list[Card], client_id: UUID, product_id: UUID, on: date) -> Card | Refusal:
    best: tuple[int, date] | None = None
    chosen: Card | None = None
    for card in cards:
        rank = specificity(card, client_id, product_id)
        if rank is None or card.effective_from > on:
            continue
        key = (rank, card.effective_from)
        if best is None or key > best:
            best, chosen = key, card
    if chosen is None:
        return Refusal(
            RefusalKind.NOT_FOUND,
            "clients.no_rate",
            "No rate card covers this client and product on that day.",
        )
    return chosen


def price_for(card: Card, tier: Tier) -> Decimal:
    extra = {
        Tier.STANDARD: Decimal(0),
        Tier.PRIORITY: card.priority_surcharge,
        Tier.RUSH: card.rush_surcharge,
    }[tier]
    return USD_CENTS(card.amount + extra)
