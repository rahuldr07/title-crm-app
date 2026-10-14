BROWSERS = (
    ("Edg/", "Edge"),
    ("OPR/", "Opera"),
    ("Firefox/", "Firefox"),
    ("Chrome/", "Chrome"),
    ("Safari/", "Safari"),
)
SYSTEMS = (
    ("Windows", "Windows"),
    ("Android", "Android"),
    ("iPhone", "iPhone"),
    ("iPad", "iPad"),
    ("Mac OS X", "macOS"),
    ("CrOS", "ChromeOS"),
    ("Linux", "Linux"),
)
UNKNOWN = "Unknown device"
USER_AGENT_LENGTH = 512


def device_label(user_agent: str | None) -> str:
    if not user_agent:
        return UNKNOWN
    browser = next((name for mark, name in BROWSERS if mark in user_agent), None)
    system = next((name for mark, name in SYSTEMS if mark in user_agent), None)
    if browser and system:
        return f"{browser} on {system}"
    return browser or system or UNKNOWN


def clean_user_agent(user_agent: str | None) -> str | None:
    if user_agent is None:
        return None
    printable = "".join(ch for ch in user_agent if ch.isprintable())
    return printable[:USER_AGENT_LENGTH] or None
