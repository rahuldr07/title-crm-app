import asyncio
import hashlib
import hmac
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import delete, exists, select, update

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.crypto import seal, unseal
from titlecrm.core.errors import Conflict, Unauthorized
from titlecrm.core.passkeys import (
    authenticated,
    authentication,
    credential_id,
    registered,
    registration,
)
from titlecrm.core.security import record
from titlecrm.modules.auth import emails, guards
from titlecrm.modules.auth.factors import (
    matching_step,
    new_recovery_codes,
    new_seed,
    normal_recovery_code,
    provisioning,
    shown,
)
from titlecrm.modules.auth.flows import Browser, issue_session, revoke_links
from titlecrm.modules.auth.models import (
    Account,
    AccountLink,
    AccountSession,
    EmailKind,
    LoginChallenge,
    Passkey,
    RecoveryCode,
    TotpCredential,
)
from titlecrm.modules.auth.passwords import hash_password, verify_password
from titlecrm.modules.auth.rules import (
    EMAIL_CODE_DIGITS,
    EMAIL_CODE_METHOD,
    FACTOR_FAILURES,
    ONE_FACTOR_METHOD,
    RESEND_GAP,
    ChallengeKind,
    email_code_valid,
    normal_email_code,
)

EXPIRED = "This sign-in has expired; enter your password again."
WRONG_STEP = "That step does not belong to this sign-in; start again with your password."
METHODS = ("passkey", "totp", "recovery_code")


def new_email_code() -> str:
    return "".join(secrets.choice("0123456789") for _ in range(EMAIL_CODE_DIGITS))


def email_code_digest(challenge: UUID, code: str) -> str:
    secret = settings().session_secret
    if secret is None:
        raise RuntimeError("TITLECRM_SESSION_SECRET is not set")
    message = f"titlecrm/email-code/v1:{challenge}:{code}".encode()
    return hmac.new(secret.get_secret_value().encode(), message, hashlib.sha256).hexdigest()


@dataclass(frozen=True, slots=True)
class Pending:
    challenge_id: UUID
    tenant_id: UUID
    account_id: UUID
    holder: Holder = LoginChallenge
    kinds: tuple[ChallengeKind, ...] = ()


type Holder = type[LoginChallenge] | type[AccountLink] | type[AccountSession]
type Check = Callable[[RequestContext, Pending], Awaitable[list[str] | None]]


@dataclass(frozen=True, slots=True)
class AuthenticatorSetup:
    secret: str
    uri: str
    qr_svg: str


async def methods_of(ctx: RequestContext, account: UUID) -> list[str]:
    held = (
        await ctx.db.execute(
            select(
                exists().where(Passkey.account_id == account),
                exists().where(
                    TotpCredential.account_id == account, TotpCredential.confirmed_at.is_not(None)
                ),
                exists().where(RecoveryCode.account_id == account, RecoveryCode.used_at.is_(None)),
            )
        )
    ).one()
    return [method for method, has in zip(METHODS, held, strict=True) if has]


async def refuse_if_enrolled(ctx: RequestContext, account: UUID) -> None:
    await ctx.db.execute(select(Account.id).where(Account.id == account).with_for_update())
    if await methods_of(ctx, account):
        raise Conflict(
            "auth.already_enrolled", "This account has a second factor already; sign in with it."
        )


async def finish(
    ctx: RequestContext,
    found: Pending,
    method: str,
    browser: Browser,
    device: bytes,
) -> tuple[str, bool]:
    claimed = await ctx.db.scalar(
        update(LoginChallenge)
        .where(
            LoginChallenge.id == found.challenge_id,
            LoginChallenge.kind.in_(found.kinds),
            LoginChallenge.used_at.is_(None),
            LoginChallenge.failures < FACTOR_FAILURES,
            LoginChallenge.expires_at > ctx.now,
        )
        .values(used_at=ctx.now)
        .returning(LoginChallenge.remember)
    )
    if claimed is None:
        raise Unauthorized("auth.challenge_expired", EXPIRED)
    await guards.clear(ctx, found.account_id, device)
    await guards.remember_device(ctx, found.account_id, device)
    await record(ctx, "sign_in.second_factor_ok", found.account_id, {"method": method})
    full = ONE_FACTOR_METHOD if method == EMAIL_CODE_METHOD else f"password+{method}"
    remember = bool(claimed)
    token, _ = await issue_session(ctx, found.account_id, full, replace(browser, remember=remember))
    return token, remember


def wrong_step() -> Conflict:
    return Conflict("auth.wrong_step", WRONG_STEP)


async def require_stage(
    ctx: RequestContext, found: Pending, kinds: tuple[ChallengeKind, ...]
) -> None:
    kind = await ctx.db.scalar(
        select(LoginChallenge.kind).where(LoginChallenge.id == found.challenge_id)
    )
    if kind not in kinds:
        raise wrong_step()


async def send_email_code(ctx: RequestContext, found: Pending) -> bool:
    await require_stage(ctx, found, (ChallengeKind.EMAIL_CODE,))
    sent = await ctx.db.scalar(
        select(LoginChallenge.email_code_sent_at).where(LoginChallenge.id == found.challenge_id)
    )
    if sent is not None and ctx.now - sent < RESEND_GAP:
        return False
    who = (
        await ctx.db.execute(
            select(Account.email, Account.name).where(Account.id == found.account_id)
        )
    ).one()
    code = new_email_code()
    await ctx.db.execute(
        update(LoginChallenge)
        .where(LoginChallenge.id == found.challenge_id)
        .values(
            email_code_hash=email_code_digest(found.challenge_id, code),
            email_code_sent_at=ctx.now,
        )
    )
    await emails.queue(
        ctx, found.account_id, EmailKind.SIGN_IN_CODE, who.email, token=code, name=who.name
    )
    await record(ctx, "sign_in.email_code_sent", found.account_id)
    return True


async def use_email_code(ctx: RequestContext, found: Pending, code: str) -> list[str] | None:
    await require_stage(ctx, found, (ChallengeKind.EMAIL_CODE,))
    normal = normal_email_code(code)
    row = (
        await ctx.db.execute(
            select(LoginChallenge.email_code_hash, LoginChallenge.email_code_sent_at).where(
                LoginChallenge.id == found.challenge_id
            )
        )
    ).one()
    if normal is None or row.email_code_hash is None:
        return None
    if not email_code_valid(row.email_code_sent_at, ctx.now):
        return None
    if not hmac.compare_digest(
        email_code_digest(found.challenge_id, normal).encode(), row.email_code_hash.encode()
    ):
        return None
    await ctx.db.execute(
        update(LoginChallenge)
        .where(LoginChallenge.id == found.challenge_id)
        .values(email_code_hash=None)
    )
    return []


async def fail(ctx: RequestContext, found: Pending, method: str, client: str) -> None:
    await ctx.db.execute(
        update(LoginChallenge)
        .where(LoginChallenge.id == found.challenge_id)
        .values(failures=LoginChallenge.failures + 1)
    )
    await guards.count_failure(ctx, found.account_id)
    await record(
        ctx, "sign_in.second_factor_failed", found.account_id, {"method": method, "client": client}
    )


async def issue_recovery_codes(ctx: RequestContext, account: UUID) -> list[str]:
    codes = new_recovery_codes()
    hashes = await asyncio.gather(*(hash_password(code) for code in codes))
    await ctx.db.execute(delete(RecoveryCode).where(RecoveryCode.account_id == account))
    ctx.db.add_all(
        RecoveryCode(tenant_id=ctx.tenant_id, account_id=account, code_hash=hashed)
        for hashed in hashes
    )
    await revoke_links(ctx, account)
    await record(ctx, "recovery_codes.issued", account)
    return [shown(code) for code in codes]


async def start_totp(ctx: RequestContext, found: Pending) -> AuthenticatorSetup:
    await refuse_if_enrolled(ctx, found.account_id)
    return await new_authenticator(ctx, found.account_id)


async def new_authenticator(ctx: RequestContext, account: UUID) -> AuthenticatorSetup:
    email = await ctx.db.scalar(select(Account.email).where(Account.id == account))
    seed, row = new_seed(), uuid7()
    await ctx.db.execute(
        delete(TotpCredential).where(
            TotpCredential.account_id == account, TotpCredential.confirmed_at.is_(None)
        )
    )
    ctx.db.add(
        TotpCredential(
            id=row,
            tenant_id=ctx.tenant_id,
            account_id=account,
            seed=await seal(ctx, seed, "totp_credentials", "seed", row),
        )
    )
    await ctx.db.flush()
    uri, svg = provisioning(seed, email or "")
    return AuthenticatorSetup(secret=seed, uri=uri, qr_svg=svg)


async def _totp_step(
    ctx: RequestContext, account: UUID, code: str, *, confirmed: bool
) -> tuple[TotpCredential, int] | None:
    state = (
        TotpCredential.confirmed_at.is_not(None)
        if confirmed
        else TotpCredential.confirmed_at.is_(None)
    )
    row = await ctx.db.scalar(
        select(TotpCredential).where(TotpCredential.account_id == account, state)
    )
    if row is None:
        return None
    seed = await unseal(ctx, row.seed, "totp_credentials", "seed", row.id)
    step = matching_step(seed, code, ctx.now, row.last_step)
    return None if step is None else (row, step)


async def confirm_seed(ctx: RequestContext, account: UUID, code: str) -> bool:
    matched = await _totp_step(ctx, account, code, confirmed=False)
    if matched is None:
        return False
    row, step = matched
    await ctx.db.execute(
        delete(TotpCredential).where(
            TotpCredential.account_id == account, TotpCredential.confirmed_at.is_not(None)
        )
    )
    row.last_step, row.confirmed_at = step, ctx.now
    return True


async def confirm_totp(ctx: RequestContext, found: Pending, code: str) -> list[str] | None:
    await refuse_if_enrolled(ctx, found.account_id)
    if not await confirm_seed(ctx, found.account_id, code):
        return None
    await record(ctx, "totp.enrolled", found.account_id)
    return await issue_recovery_codes(ctx, found.account_id)


async def use_totp(ctx: RequestContext, found: Pending, code: str) -> list[str] | None:
    return [] if await totp_matches(ctx, found.account_id, code) else None


async def totp_matches(ctx: RequestContext, account: UUID, code: str) -> bool:
    matched = await _totp_step(ctx, account, code, confirmed=True)
    if matched is None:
        return False
    row, step = matched
    claimed = await ctx.db.scalar(
        update(TotpCredential)
        .where(
            TotpCredential.id == row.id,
            (TotpCredential.last_step.is_(None)) | (TotpCredential.last_step < step),
        )
        .values(last_step=step)
        .returning(TotpCredential.id)
    )
    return claimed is not None


async def use_recovery_code(ctx: RequestContext, found: Pending, code: str) -> list[str] | None:
    return [] if await recovery_code_matches(ctx, found.account_id, code) else None


async def recovery_code_matches(ctx: RequestContext, account: UUID, code: str) -> bool:
    normal = normal_recovery_code(code)
    if normal is None:
        return False
    rows = (
        await ctx.db.execute(
            select(RecoveryCode.id, RecoveryCode.code_hash).where(
                RecoveryCode.account_id == account, RecoveryCode.used_at.is_(None)
            )
        )
    ).all()
    for row in rows:
        if (await verify_password(normal, row.code_hash))[0]:
            claimed = await ctx.db.scalar(
                update(RecoveryCode)
                .where(RecoveryCode.id == row.id, RecoveryCode.used_at.is_(None))
                .values(used_at=ctx.now)
                .returning(RecoveryCode.id)
            )
            if claimed is None:
                return False
            await record(ctx, "recovery_code.used", account, {"left": len(rows) - 1})
            return True
    return False


async def set_passkey_challenge(
    ctx: RequestContext, holder: Holder, row: UUID | None, value: bytes | None
) -> None:
    await ctx.db.execute(update(holder).where(holder.id == row).values(passkey_challenge=value))


async def take_passkey_challenge(
    ctx: RequestContext, holder: Holder, row: UUID | None
) -> bytes | None:
    challenge = await ctx.db.scalar(
        select(holder.passkey_challenge).where(holder.id == row).with_for_update()
    )
    await set_passkey_challenge(ctx, holder, row, None)
    return challenge


async def new_passkey(
    ctx: RequestContext,
    account: UUID,
    challenge: bytes | None,
    credential: dict[str, Any],
    name: str,
) -> bool:
    verified = None if challenge is None else registered(credential, challenge)
    if verified is None:
        return False
    key, public_key, sign_count = verified
    if await ctx.db.scalar(select(Passkey.id).where(Passkey.credential_id == key)):
        return False
    ctx.db.add(
        Passkey(
            tenant_id=ctx.tenant_id,
            account_id=account,
            credential_id=key,
            public_key=public_key,
            sign_count=sign_count,
            name=name,
        )
    )
    return True


async def start_passkey(ctx: RequestContext, found: Pending) -> dict[str, Any]:
    await refuse_if_enrolled(ctx, found.account_id)
    who = (
        await ctx.db.execute(
            select(Account.email, Account.name).where(Account.id == found.account_id)
        )
    ).one()
    options, challenge = registration(found.account_id, who.email, who.name)
    await set_passkey_challenge(ctx, found.holder, found.challenge_id, challenge)
    return options


async def add_passkey(
    ctx: RequestContext, found: Pending, credential: dict[str, Any], name: str
) -> list[str] | None:
    await refuse_if_enrolled(ctx, found.account_id)
    challenge = await take_passkey_challenge(ctx, found.holder, found.challenge_id)
    if not await new_passkey(ctx, found.account_id, challenge, credential, name):
        return None
    await record(ctx, "passkey.added", found.account_id)
    return await issue_recovery_codes(ctx, found.account_id)


async def passkey_request(ctx: RequestContext, account: UUID) -> tuple[dict[str, Any], bytes]:
    known = (
        await ctx.db.scalars(select(Passkey.credential_id).where(Passkey.account_id == account))
    ).all()
    if not known:
        raise Conflict("auth.no_passkey", "This account has no passkey; use another method.")
    return authentication(list(known))


async def passkey_options(ctx: RequestContext, found: Pending) -> dict[str, Any]:
    options, challenge = await passkey_request(ctx, found.account_id)
    await set_passkey_challenge(ctx, found.holder, found.challenge_id, challenge)
    return options


async def session_passkey_options(
    ctx: RequestContext, session: UUID, account: UUID
) -> dict[str, Any]:
    options, challenge = await passkey_request(ctx, account)
    await set_passkey_challenge(ctx, AccountSession, session, challenge)
    return options


async def passkey_matches(
    ctx: RequestContext, account: UUID, credential: dict[str, Any], challenge: bytes | None
) -> bool:
    raw = credential_id(credential)
    key = (
        None
        if challenge is None or raw is None
        else await ctx.db.scalar(
            select(Passkey)
            .where(Passkey.account_id == account, Passkey.credential_id == raw)
            .with_for_update()
        )
    )
    if key is None or challenge is None:
        return False
    count = authenticated(credential, challenge, key.public_key, key.sign_count)
    if count is None:
        return False
    key.sign_count, key.last_used_at = count, ctx.now
    return True


async def use_passkey(
    ctx: RequestContext, found: Pending, credential: dict[str, Any]
) -> list[str] | None:
    challenge = await take_passkey_challenge(ctx, found.holder, found.challenge_id)
    return [] if await passkey_matches(ctx, found.account_id, credential, challenge) else None


async def session_passkey_matches(
    ctx: RequestContext, session: UUID, account: UUID, credential: dict[str, Any]
) -> bool:
    challenge = await take_passkey_challenge(ctx, AccountSession, session)
    return await passkey_matches(ctx, account, credential, challenge)
