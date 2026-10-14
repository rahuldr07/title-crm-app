import json
from collections.abc import Sequence
from typing import Any
from uuid import UUID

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

RP_NAME = "Title CRM"
VERIFIED = UserVerificationRequirement.REQUIRED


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
        rp_name=RP_NAME,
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
