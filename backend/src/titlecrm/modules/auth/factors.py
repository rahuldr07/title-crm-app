import base64
import hmac
import json
import re
import secrets
from collections.abc import Sequence
from datetime import datetime
from typing import Any
from uuid import UUID

import pyotp
import segno
import webauthn
from webauthn.helpers import parse_authentication_credential_json
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from titlecrm.core.config import settings
from titlecrm.modules.auth.rules import RECOVERY_CODES

ISSUER = "Title CRM"
CODE_BYTES = 10
CODE_GROUP = 4
RECOVERY_CODE = re.compile(r"[A-Z2-7]{16}")
RESET_CODE = re.compile(r"[0-9]{8}")
VERIFIED = UserVerificationRequirement.REQUIRED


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


def rp_id() -> str:
    found = settings().passkey_rp_id
    if found is None:
        raise RuntimeError("TITLECRM_PASSKEY_RP_ID is not set, so passkeys cannot be used")
    return found


def registration(
    account: UUID, email: str, name: str, known: Sequence[bytes] = ()
) -> tuple[dict[str, Any], bytes]:
    options = webauthn.generate_registration_options(
        rp_id=rp_id(),
        rp_name=ISSUER,
        user_name=email,
        user_id=account.bytes,
        user_display_name=name,
        exclude_credentials=[PublicKeyCredentialDescriptor(id=key) for key in known],
        authenticator_selection=AuthenticatorSelectionCriteria(
            user_verification=VERIFIED, resident_key=ResidentKeyRequirement.PREFERRED
        ),
    )
    return json.loads(webauthn.options_to_json(options)), options.challenge


def registered(credential: dict[str, Any], challenge: bytes) -> tuple[bytes, bytes, int] | None:
    try:
        found = webauthn.verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id(),
            expected_origin=settings().allowed_origins,
            require_user_verification=True,
        )
    except WebAuthnException, ValueError:
        return None
    return found.credential_id, found.credential_public_key, found.sign_count


def authentication(credentials: list[bytes]) -> tuple[dict[str, Any], bytes]:
    options = webauthn.generate_authentication_options(
        rp_id=rp_id(),
        allow_credentials=[PublicKeyCredentialDescriptor(id=known) for known in credentials],
        user_verification=VERIFIED,
    )
    return json.loads(webauthn.options_to_json(options)), options.challenge


def credential_id(credential: dict[str, Any]) -> bytes | None:
    try:
        return parse_authentication_credential_json(credential).raw_id
    except WebAuthnException, ValueError:
        return None


def authenticated(
    credential: dict[str, Any], challenge: bytes, public_key: bytes, sign_count: int
) -> int | None:
    try:
        found = webauthn.verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id(),
            expected_origin=settings().allowed_origins,
            credential_public_key=public_key,
            credential_current_sign_count=sign_count,
            require_user_verification=True,
        )
    except WebAuthnException, ValueError:
        return None
    return found.new_sign_count
