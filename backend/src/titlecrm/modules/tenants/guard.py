import time
from math import ceil

from limits import parse
from limits.limits import RateLimitItem
from limits.storage import MemoryStorage
from limits.strategies import MovingWindowRateLimiter

from titlecrm.core.errors import TooMany

PER_CLIENT = parse("60/10 minutes")
PER_EMAIL = parse("10/10 minutes")
FAILED_PER_CLIENT = parse("10/10 minutes")


class PlatformGuard:
    def __init__(self) -> None:
        self.window = MovingWindowRateLimiter(MemoryStorage())

    def _refuse(self, item: RateLimitItem, key: str) -> TooMany:
        stats = self.window.get_window_stats(item, key)
        return TooMany(
            "tenants.too_many_attempts",
            "Too many attempts; try again later.",
            headers={"retry-after": str(max(1, ceil(stats.reset_time - time.time())))},
        )

    def attempt(self, client: str, email: str) -> None:
        if not self.window.test(FAILED_PER_CLIENT, f"failed:{client}"):
            raise self._refuse(FAILED_PER_CLIENT, f"failed:{client}")
        if not self.window.hit(PER_CLIENT, f"client:{client}"):
            raise self._refuse(PER_CLIENT, f"client:{client}")
        if not self.window.hit(PER_EMAIL, f"email:{email}"):
            raise self._refuse(PER_EMAIL, f"email:{email}")

    def failed(self, client: str) -> None:
        self.window.hit(FAILED_PER_CLIENT, f"failed:{client}")
