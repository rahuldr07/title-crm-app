from collections.abc import Iterable, Mapping, Sequence
from datetime import date, timedelta

from titlecrm.core.words import closest

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def day_of(received: str, today: date) -> date:
    if received == "yesterday":
        return today - timedelta(days=1)
    return today - timedelta(days=(today.weekday() - DAYS.index(received) - 1) % 7 + 1)


def together[K, V](found: Sequence[Mapping[K, V]]) -> dict[K, V]:
    if not found:
        return {}
    first, *others = found
    return {key: value for key, value in first.items() if all(key in other for other in others)}


def corrections(words: Sequence[str], texts: Iterable[str]) -> list[tuple[str, str]]:
    seen = list(texts)
    return [
        (word, read) for word in words if (read := closest(word, seen)) is not None and read != word
    ]
