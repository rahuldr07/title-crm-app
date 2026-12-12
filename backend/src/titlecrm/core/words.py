import re
from collections.abc import Iterable

QUOTES = re.compile("['\u2019]")
BREAKS = re.compile(r"[\W_]+")
NOT_DIGITS = re.compile(r"[^0-9]+")
FEWEST_LETTERS = 4
TWO_EDITS_FROM = 7
MOST_FOUND = 200
SHORTEST_WORD = 2
MOST_WORDS = 8


def words(text: str) -> tuple[str, ...]:
    return tuple(word for word in BREAKS.split(QUOTES.sub("", text.lower())) if word)


def search_words(text: str) -> tuple[str, ...]:
    kept = dict.fromkeys(word for word in words(text) if len(word) >= SHORTEST_WORD)
    return tuple(kept)[:MOST_WORDS]


def bare(text: str) -> str:
    return BREAKS.sub("", text.lower())


def digits(text: str) -> str:
    return NOT_DIGITS.sub("", text)


def starts_word(text: str, word: str) -> bool:
    return any(found.startswith(word) for found in words(text))


def edits(a: str, b: str) -> int:
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        corner, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            corner, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, corner + (x != y))
    return row[-1]


def closest(word: str, texts: Iterable[str]) -> str | None:
    if any(c.isdigit() for c in word) or sum(c.isalpha() for c in word) < FEWEST_LETTERS:
        return None
    best, near = None, 3 if len(word) >= TWO_EDITS_FROM else 2
    for text in texts:
        for other in words(text):
            gap = edits(word, other)
            if gap < near:
                best, near = other, gap
    return best
