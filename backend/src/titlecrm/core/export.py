import unicodedata
from collections.abc import Iterable, Sequence
from typing import Any

from pydantic_core import to_jsonable_python


def plain(row: object, columns: Sequence[str]) -> dict[str, Any]:
    return {name: to_jsonable_python(getattr(row, name)) for name in columns}


def plain_all(rows: Iterable[object], columns: Sequence[str]) -> list[dict[str, Any]]:
    return [plain(row, columns) for row in rows]


def trim[T](rows: Iterable[T], limit: int) -> tuple[list[T], bool]:
    found = list(rows)
    return found[:limit], len(found) > limit


def _plain(ch: str) -> bool:
    return ch.isspace() or unicodedata.category(ch) == "Cc"


def defuse(value: str) -> str:
    lead = next((ch for ch in value if not _plain(ch)), "")
    if lead in ("=", "+", "-", "@") or (value and unicodedata.category(value[0]) == "Cc"):
        return f"'{value}"
    return value
