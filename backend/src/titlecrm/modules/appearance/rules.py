from enum import StrEnum


class Layout(StrEnum):
    MAIN = "main"
    REFERENCE = "reference"


DEFAULT = Layout.REFERENCE
