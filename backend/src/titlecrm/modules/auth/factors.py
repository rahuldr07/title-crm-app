import base64
import hmac
import re
import secrets
from datetime import datetime

import pyotp
import segno

from titlecrm.modules.auth.rules import RECOVERY_CODES

ISSUER = "Title CRM"
CODE_BYTES = 10
CODE_GROUP = 4
RECOVERY_CODE = re.compile(r"[A-Z2-7]{16}")
RESET_CODE = re.compile(r"[0-9]{8}")


def new_seed() -> str:
    return pyotp.random_base32()


def provisioning(seed: str, email: str) -> tuple[str, str]:
    uri = pyotp.TOTP(seed).provisioning_uri(name=email, issuer_name=ISSUER)
    return uri, segno.make(uri, error="m").svg_inline(scale=4)


def matching_step(seed: str, code: str, now: datetime, after: int | None) -> int | None:
    totp = pyotp.TOTP(seed)
    current = totp.timecode(now)
    for step in (current - 1, current, current + 1):
        if (after is None or step > after) and hmac.compare_digest(totp.generate_otp(step), code):
            return step
    return None


def new_recovery_codes() -> list[str]:
    return [
        base64.b32encode(secrets.token_bytes(CODE_BYTES)).decode() for _ in range(RECOVERY_CODES)
    ]


def shown(code: str) -> str:
    return "-".join(code[i : i + CODE_GROUP] for i in range(0, len(code), CODE_GROUP))


def normal_recovery_code(code: str) -> str | None:
    normal = re.sub(r"[\s-]", "", code).upper()
    return normal if RECOVERY_CODE.fullmatch(normal) else None


def new_reset_code() -> str:
    return f"{secrets.randbelow(10**8):08d}"


def shown_reset_code(code: str) -> str:
    return f"{code[:4]}-{code[4:]}"


def normal_reset_code(code: str) -> str | None:
    normal = re.sub(r"[\s-]", "", code)
    return normal if RESET_CODE.fullmatch(normal) else None
