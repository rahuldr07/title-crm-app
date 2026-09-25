from dataclasses import dataclass
from enum import StrEnum


class RefusalKind(StrEnum):
    FORBIDDEN = "forbidden"
    NOT_FOUND = "not_found"
    CONFLICT = "conflict"
    INVALID = "invalid"


@dataclass(frozen=True, slots=True)
class Refusal:
    kind: RefusalKind
    code: str
    detail: str
