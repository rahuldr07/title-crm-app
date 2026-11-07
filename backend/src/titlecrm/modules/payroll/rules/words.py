ONES = (
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
)
TENS = ("", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety")


TWENTY = 20
HUNDRED = 100
THOUSAND = 1000
LAKH = 100_000
CRORE = 10_000_000


def _two(value: int) -> str:
    if value < TWENTY:
        return ONES[value]
    return TENS[value // 10] + (f" {ONES[value % 10]}" if value % 10 else "")


def _three(value: int) -> str:
    if value >= HUNDRED:
        rest = f" {_two(value % 100)}" if value % 100 else ""
        return f"{ONES[value // 100]} Hundred{rest}"
    return _two(value)


def _spell(size: int) -> list[str]:
    spoken = [*_spell(size // CRORE), "Crore"] if size >= CRORE else []
    parts = [(size % CRORE // LAKH, "Lakh"), (size % LAKH // THOUSAND, "Thousand")]
    spoken += [f"{_three(count)} {unit}" for count, unit in parts if count]
    if size % THOUSAND:
        spoken.append(_three(size % THOUSAND))
    return spoken


def in_words(rupees: int) -> str:
    if rupees == 0:
        return "Zero"
    return ("Minus " if rupees < 0 else "") + " ".join(_spell(abs(rupees))) + " Only"
