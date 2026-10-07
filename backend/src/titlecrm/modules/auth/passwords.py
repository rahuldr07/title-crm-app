import hashlib
import hmac
import threading
import unicodedata
from functools import cache

from anyio import CapacityLimiter, to_thread
from pwdlib.hashers.argon2 import Argon2Hasher
from zxcvbn import zxcvbn

from titlecrm.core.config import settings
from titlecrm.core.errors import Invalid
from titlecrm.infrastructure import pwned

HASHER = Argon2Hasher(time_cost=3, memory_cost=65536, parallelism=4, hash_len=32, salt_len=16)
PEPPER_VERSION = "p1"
SHORTEST, LONGEST, SCORED = 12, 128, 72
STRONG_ENOUGH = 3
BREACHED = "This password has appeared in a data breach; choose another."
SHORTEST_CONTEXT_WORD = 3
_scoring = threading.Lock()


@cache
def _limiter() -> CapacityLimiter:
    return CapacityLimiter(4)


def _peppered(password: str) -> str:
    pepper = settings().password_pepper
    if pepper is None:
        raise RuntimeError("TITLECRM_PASSWORD_PEPPER is not set, so passwords cannot be checked")
    normal = unicodedata.normalize("NFC", password).encode()
    return hmac.new(pepper.get_secret_value().encode(), normal, hashlib.sha256).hexdigest()


def _hash(password: str) -> str:
    return f"{PEPPER_VERSION}${HASHER.hash(_peppered(password))}"


def _verify(password: str, stored: str) -> tuple[bool, str | None]:
    version, _, inner = stored.partition("$")
    if version != PEPPER_VERSION or not HASHER.verify(_peppered(password), inner):
        return False, None
    return True, _hash(password) if HASHER.check_needs_rehash(inner) else None


@cache
def _decoy() -> str:
    return _hash("decoy password that nobody has")


async def hash_password(password: str) -> str:
    return await to_thread.run_sync(_hash, password, limiter=_limiter())


async def verify_password(password: str, stored: str | None) -> tuple[bool, str | None]:
    if stored is None:
        await to_thread.run_sync(_verify, password, _decoy(), limiter=_limiter())
        return False, None
    return await to_thread.run_sync(_verify, password, stored, limiter=_limiter())


def weakness(password: str, context: list[str]) -> str | None:
    normal = unicodedata.normalize("NFC", password)
    if not SHORTEST <= len(normal) <= LONGEST:
        return f"A password is {SHORTEST} to {LONGEST} characters long."
    lowered = normal.casefold()
    for word in ["titlecrm", *context]:
        if len(word) >= SHORTEST_CONTEXT_WORD and word.casefold() in lowered:
            return "A password may not contain your name, your email or the company's name."
    with _scoring:
        score = zxcvbn(normal[:SCORED], user_inputs=context)["score"]
    if score < STRONG_ENOUGH:
        return "That password is too easy to guess; a few unrelated words make a strong one."
    return None


async def screened(password: str, context: list[str]) -> bool:
    problem = weakness(password, context)
    if problem is not None:
        raise Invalid("auth.weak_password", problem, fields={"password": problem})
    found = await pwned.breached(password)
    if found:
        raise Invalid("auth.breached_password", BREACHED, fields={"password": BREACHED})
    return found is not None


async def breached(password: str) -> bool | None:
    return await pwned.breached(password)
