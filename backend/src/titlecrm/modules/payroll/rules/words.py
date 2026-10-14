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


def _two(value: int) -> str:
    if value < TWENTY:
        return ONES[value]
    return TENS[value // 10] + (f" {ONES[value % 10]}" if value % 10 else "")


def _three(value: int) -> str:
    if value >= HUNDRED:
        rest = f" {_two(value % 100)}" if value % 100 else ""
        return f"{ONES[value // 100]} Hundred{rest}"
    return _two(value)


def in_words(rupees: int) -> str:
    if rupees == 0:
        return "Zero"
    size = abs(rupees)
    parts = [
        (size // 10_000_000, "Crore"),
        (size % 10_000_000 // 100_000, "Lakh"),
        (size % 100_000 // 1000, "Thousand"),
    ]
    spoken = [f"{_three(count)} {unit}" for count, unit in parts if count]
    if size % 1000:
        spoken.append(_three(size % 1000))
    return ("Minus " if rupees < 0 else "") + " ".join(spoken) + " Only"
