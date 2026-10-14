import base64
import binascii
import hashlib
import hmac
import json
import secrets
import struct
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Any

from limits import parse
from limits.limits import RateLimitItem
from limits.storage import MemoryStorage
from limits.strategies import MovingWindowRateLimiter

from titlecrm.core.config import settings
from titlecrm.core.errors import Invalid

ALGORITHM = "PBKDF2/SHA-256"
KEY_LENGTH = 32
PREFIX_BYTES = KEY_LENGTH // 2
LABEL = b"titlecrm.altcha.challenge"
MOST_COUNTER = 0xFFFFFFFF
MOST_PAYLOAD = 8192
MOST_COST = 1_000_000
MOST_REMEMBERED = 100_000
KNOWN = {"algorithm", "cost", "data", "expiresAt", "keyLength", "keyPrefix", "nonce", "salt"}
REQUIRED = "Solve the proof-of-work check and send its answer, then try again."
type Parameters = dict[str, Any]


class Purpose(StrEnum):
    SIGN_IN = "sign_in"
    RESET = "reset"
    RECOVERY = "recovery"


class Verdict(StrEnum):
    OK = "ok"
    MISSING = "missing"
    MALFORMED = "malformed"
    BAD_SIGNATURE = "bad_signature"
    EXPIRED = "expired"
    WRONG_BINDING = "wrong_binding"
    WRONG_SOLUTION = "wrong_solution"
    REPLAYED = "replayed"


@dataclass(frozen=True, slots=True)
class Challenge:
    parameters: Parameters
    signature: str


def secret_key() -> bytes:
    found = settings().session_secret
    if found is None:
        raise RuntimeError("TITLECRM_SESSION_SECRET is not set")
    return hmac.new(found.get_secret_value().encode(), LABEL, hashlib.sha256).digest()


def sign(parameters: Mapping[str, Any], key: bytes) -> str:
    body = json.dumps(parameters, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hmac.new(key, body.encode(), hashlib.sha256).hexdigest()


def derive(parameters: Mapping[str, Any], counter: int) -> bytes:
    return hashlib.pbkdf2_hmac(
        "sha256",
        bytes.fromhex(parameters["nonce"]) + struct.pack(">I", counter),
        bytes.fromhex(parameters["salt"]),
        parameters["cost"],
        parameters["keyLength"],
    )


def bound(purpose: Purpose, client: str) -> dict[str, str]:
    return {"client": client, "purpose": purpose.value}


@dataclass(frozen=True, slots=True)
class Tuning:
    key: bytes
    cost: int
    ttl: int


def issue(purpose: Purpose, client: str, now: datetime, tuning: Tuning) -> Challenge:
    cost = tuning.cost
    parameters: Parameters = {
        "algorithm": ALGORITHM,
        "cost": cost,
        "data": bound(purpose, client),
        "expiresAt": int(now.timestamp()) + tuning.ttl,
        "keyLength": KEY_LENGTH,
        "nonce": secrets.token_bytes(16).hex(),
        "salt": secrets.token_bytes(16).hex(),
    }
    chosen = cost + secrets.randbelow(cost)
    parameters["keyPrefix"] = derive(parameters, chosen)[:PREFIX_BYTES].hex()
    return Challenge(parameters, sign(parameters, tuning.key))


def solve(challenge: Challenge, limit: int = MOST_COUNTER) -> dict[str, Any] | None:
    wanted = bytes.fromhex(challenge.parameters["keyPrefix"])
    for counter in range(limit + 1):
        found = derive(challenge.parameters, counter)
        if found.startswith(wanted):
            return {"counter": counter, "derivedKey": found.hex()}
    return None


def payload_of(challenge: Challenge, solution: Mapping[str, Any]) -> str:
    body = {
        "challenge": {"parameters": challenge.parameters, "signature": challenge.signature},
        "solution": dict(solution),
    }
    return base64.b64encode(json.dumps(body).encode()).decode()


def _hex(value: object, length: int | None = None) -> bool:
    if (
        not isinstance(value, str)
        or len(value) % 2
        or (length is not None and len(value) != length)
    ):
        return False
    try:
        bytes.fromhex(value)
    except ValueError:
        return False
    return True


def _whole(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _shaped(parameters: object, signature: object) -> bool:
    if not isinstance(parameters, dict) or not isinstance(signature, str):
        return False
    return (
        not set(parameters) - KNOWN
        and parameters.get("algorithm") == ALGORITHM
        and _whole(parameters.get("cost"))
        and 1 <= parameters["cost"] <= MOST_COST
        and parameters.get("keyLength") == KEY_LENGTH
        and _hex(parameters.get("keyPrefix"))
        and len(parameters["keyPrefix"]) <= KEY_LENGTH * 2
        and _hex(parameters.get("nonce"), 32)
        and _hex(parameters.get("salt"), 32)
        and _whole(parameters.get("expiresAt"))
        and isinstance(parameters.get("data"), dict)
    )


def _opened(raw: str) -> tuple[Parameters, str, dict[str, Any]] | None:
    if len(raw) > MOST_PAYLOAD:
        return None
    try:
        body = json.loads(base64.b64decode(raw, validate=True))
        challenge, solution = body["challenge"], body["solution"]
        parameters, signature = challenge["parameters"], challenge.get("signature")
    except ValueError, KeyError, TypeError, binascii.Error, RecursionError:
        return None
    if not _shaped(parameters, signature) or not isinstance(solution, dict):
        return None
    return parameters, str(signature), solution


def solved(parameters: Parameters, solution: Mapping[str, Any]) -> bool:
    counter, shown = solution.get("counter"), solution.get("derivedKey")
    if counter is None or not _whole(counter) or not 0 <= counter <= MOST_COUNTER:
        return False
    if not _hex(shown):
        return False
    found = derive(parameters, counter).hex()
    return hmac.compare_digest(found.encode(), str(shown).lower().encode()) and found.startswith(
        parameters["keyPrefix"].lower()
    )


def refusal_of(
    parameters: Parameters, signature: str, binding: dict[str, str], now: datetime, key: bytes
) -> Verdict | None:
    if not hmac.compare_digest(signature.encode(), sign(parameters, key).encode()):
        return Verdict.BAD_SIGNATURE
    if parameters["expiresAt"] <= int(now.timestamp()):
        return Verdict.EXPIRED
    if parameters["data"] != binding:
        return Verdict.WRONG_BINDING
    return None


def verify(
    raw: str, binding: dict[str, str], now: datetime, key: bytes
) -> tuple[Verdict, str | None]:
    opened = _opened(raw)
    if opened is None:
        return Verdict.MALFORMED, None
    parameters, signature, solution = opened
    refused = refusal_of(parameters, signature, binding, now, key)
    if refused is not None:
        return refused, None
    if not solved(parameters, solution):
        return Verdict.WRONG_SOLUTION, None
    return Verdict.OK, parameters["nonce"]


class Gate:
    def __init__(self) -> None:
        self.window = MovingWindowRateLimiter(MemoryStorage())
        self.spent: dict[str, int] = {}

    def enabled(self) -> bool:
        return settings().altcha_enabled

    def _rate(self) -> RateLimitItem:
        return parse(f"{max(settings().altcha_after_failures, 1)}/hour")

    def required(self, purpose: Purpose, client: str) -> bool:
        if not self.enabled():
            return False
        if settings().altcha_after_failures == 0:
            return True
        return not self.window.test(self._rate(), f"{purpose.value}:{client}")

    def failed(self, purpose: Purpose, client: str) -> None:
        if self.enabled():
            self.window.hit(self._rate(), f"{purpose.value}:{client}")

    def _spend(self, nonce: str, expires_at: int, now: datetime) -> bool:
        if len(self.spent) >= MOST_REMEMBERED:
            moment = int(now.timestamp())
            self.spent = {seen: until for seen, until in self.spent.items() if until > moment}
        if nonce in self.spent:
            return False
        self.spent[nonce] = expires_at
        return True

    def issue(self, purpose: Purpose, client: str, now: datetime) -> Challenge:
        found = settings()
        tuning = Tuning(secret_key(), found.altcha_cost, found.altcha_ttl_seconds)
        return issue(purpose, client, now, tuning)

    def check(self, purpose: Purpose, client: str, proof: str | None, now: datetime) -> Verdict:
        if not self.required(purpose, client):
            return Verdict.OK
        if proof is None:
            return Verdict.MISSING
        verdict, nonce = verify(proof, bound(purpose, client), now, secret_key())
        if verdict is not Verdict.OK or nonce is None:
            return verdict
        until = int(now.timestamp()) + settings().altcha_ttl_seconds
        return Verdict.OK if self._spend(nonce, until, now) else Verdict.REPLAYED

    def demand(self, purpose: Purpose, client: str, proof: str | None, now: datetime) -> None:
        if self.check(purpose, client, proof, now) is not Verdict.OK:
            raise Invalid(
                "auth.proof_required", REQUIRED, fields={"proof": "A valid proof-of-work answer."}
            )
