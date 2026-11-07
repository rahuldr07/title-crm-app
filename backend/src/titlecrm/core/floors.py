from collections.abc import Collection, Sequence
from uuid import UUID

from titlecrm.core.refusal import Refusal, RefusalKind


def own_request(decider: UUID, parties: Collection[UUID]) -> Refusal | None:
    if decider in parties:
        return Refusal(
            RefusalKind.FORBIDDEN,
            "permissions.own_request",
            "That request is yours, so someone else has to decide it.",
        )
    return None


def own_box(counter: UUID, custodian: UUID) -> Refusal | None:
    if counter == custodian:
        return Refusal(
            RefusalKind.FORBIDDEN,
            "permissions.own_box",
            "You look after this box, so someone else has to count it.",
        )
    return None


def own_work(approver: UUID, workers: Collection[UUID]) -> Refusal | None:
    if approver in workers:
        return Refusal(
            RefusalKind.FORBIDDEN,
            "permissions.own_work",
            "You prepared or changed this, so someone else has to approve it.",
        )
    return None


def hard_block(blocks: Sequence[str]) -> Refusal | None:
    if blocks:
        return Refusal(
            RefusalKind.FORBIDDEN,
            "permissions.hard_block",
            f"{blocks[0]} blocks this, and no permission can override it; choose someone else.",
        )
    return None
