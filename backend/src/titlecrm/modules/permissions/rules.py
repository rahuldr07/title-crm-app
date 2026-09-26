from dataclasses import dataclass
from uuid import UUID

from titlecrm.core.refusal import Refusal, RefusalKind

MANAGE = "permissions.manage"


@dataclass(frozen=True, slots=True, order=True)
class Held:
    account_id: UUID
    capability: str


@dataclass(frozen=True, slots=True)
class Impact:
    gained: tuple[Held, ...]
    lost: tuple[Held, ...]


def impact(before: frozenset[Held], after: frozenset[Held]) -> Impact:
    return Impact(tuple(sorted(after - before)), tuple(sorted(before - after)))


def check_managers(after: frozenset[Held]) -> Refusal | None:
    if any(held.capability == MANAGE for held in after):
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "permissions.last_manager",
        "No one would be left able to change permissions;"
        " keep at least one person with permissions.manage.",
    )
