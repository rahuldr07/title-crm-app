from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from titlecrm.core.refusal import Refusal, RefusalKind

SCOPES = ("own", "department", "company")

type Access = Mapping[str, str]


@dataclass(frozen=True, slots=True, order=True)
class Change:
    account_id: UUID
    permission: str
    before: str | None
    after: str | None

    @property
    def needed(self) -> str:
        return max((s for s in (self.before, self.after) if s is not None), key=SCOPES.index)


@dataclass(frozen=True, slots=True)
class Impact:
    gained: tuple[Change, ...]
    lost: tuple[Change, ...]
    narrowed: tuple[Change, ...]

    @property
    def changes(self) -> tuple[Change, ...]:
        return self.gained + self.lost + self.narrowed


@dataclass(frozen=True, slots=True)
class Placement:
    role_id: UUID
    second_id: UUID | None
    second_ends_at: datetime | None


def covers(access: Access, permission: str, scope: str) -> bool:
    held = access.get(permission)
    return held is not None and SCOPES.index(held) >= SCOPES.index(scope)


def impact(before: Mapping[UUID, Access], after: Mapping[UUID, Access]) -> Impact:
    gained: list[Change] = []
    lost: list[Change] = []
    narrowed: list[Change] = []
    for account in sorted(before.keys() | after.keys()):
        was, now = before.get(account, {}), after.get(account, {})
        for permission in sorted(was.keys() | now.keys()):
            old, new = was.get(permission), now.get(permission)
            if old == new:
                continue
            change = Change(account, permission, old, new)
            if new is None:
                lost.append(change)
            elif old is None or SCOPES.index(new) > SCOPES.index(old):
                gained.append(change)
            else:
                narrowed.append(change)
    return Impact(tuple(gained), tuple(lost), tuple(narrowed))


SHOWN_BY = {"orders.read_all": "orders.view"}


def reaches(access: Access, permission: str, scope: str) -> bool:
    return covers(access, permission, scope) or (
        permission in SHOWN_BY and covers(access, SHOWN_BY[permission], scope)
    )


def check_reach(held: Access | None, changes: Iterable[Change], exempt: Access) -> Refusal | None:
    if held is None:
        return None
    beyond = sorted(
        {
            change.permission
            for change in changes
            if not reaches(held, change.permission, change.needed)
            and not reaches(exempt, change.permission, change.needed)
        }
    )
    if not beyond:
        return None
    return Refusal(
        RefusalKind.FORBIDDEN,
        "permissions.beyond_own",
        "You can give or take away only what you hold yourself, at no wider scope;"
        f" this would change {', '.join(beyond)}.",
    )


def check_owners(before: int, after: int) -> Refusal | None:
    if after > 0 or before == 0:
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "permissions.last_owner",
        "No one would be left in the Owner role; keep at least one active person in it.",
    )


def check_second(wanted: Placement, owner: UUID, now: datetime) -> Refusal | None:
    if wanted.second_id is None:
        if wanted.second_ends_at is not None:
            return Refusal(
                RefusalKind.INVALID,
                "permissions.end_without_role",
                "An end date needs a second role to end.",
            )
        return None
    if wanted.second_id == owner:
        return Refusal(
            RefusalKind.CONFLICT,
            "permissions.owner_second",
            "The Owner role is never a second role and never ends; make it the job role instead.",
        )
    if wanted.second_id == wanted.role_id:
        return Refusal(
            RefusalKind.INVALID,
            "permissions.same_role",
            "The second role must differ from the job role.",
        )
    if wanted.second_ends_at is not None and wanted.second_ends_at <= now:
        return Refusal(
            RefusalKind.INVALID,
            "permissions.ends_in_past",
            "The end date has already passed; choose a later one.",
        )
    return None
