from dataclasses import dataclass
from datetime import datetime, timedelta

from titlecrm.modules.documents.rules import CAP_CEILING, CAP_FLOOR

QUIET = timedelta(seconds=60)


@dataclass(slots=True)
class Cap:
    ceiling: int = 8
    live: int = 8
    quiet_until: datetime | None = None


CAP = Cap()


def configure(ceiling: int) -> None:
    bounded = min(CAP_CEILING, max(CAP_FLOOR, ceiling))
    CAP.ceiling = bounded
    CAP.live = min(CAP.live, bounded)


def pressure(now: datetime) -> None:
    CAP.live = max(CAP_FLOOR, CAP.live // 2)
    CAP.quiet_until = now + QUIET


def recover(now: datetime) -> None:
    if CAP.quiet_until is None or now < CAP.quiet_until or CAP.live >= CAP.ceiling:
        return
    CAP.live += 1
    CAP.quiet_until = now + QUIET


def reset(ceiling: int = 8) -> None:
    CAP.ceiling = ceiling
    CAP.live = ceiling
    CAP.quiet_until = None
