from typing import Any
from uuid import UUID

from sqlalchemy import Row, delete, exists, func, select, update

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound, TooMany, refused
from titlecrm.core.security import record
from titlecrm.modules.auth import challenges, emails
from titlecrm.modules.auth.challenges import AuthenticatorSetup, issue_recovery_codes
from titlecrm.modules.auth.factors import registered, registration
from titlecrm.modules.auth.flows import lock_own, revoke_links, signed_in_account
from titlecrm.modules.auth.links import recent_emails
from titlecrm.modules.auth.models import (
    AccountSession,
    EmailKind,
    Passkey,
    RecoveryCode,
    TotpCredential,
)
from titlecrm.modules.auth.rules import MOST_PASSKEYS, keeps_a_factor, may_change_passkeys, may_send
from titlecrm.modules.auth.schemas import PasskeyOut, RecoveryCodesOut, SecondFactorsOut

CHANGES = {
    "authenticator_added": "A new authenticator app was set up on your Title CRM account; any"
    " earlier one no longer works.",
    "authenticator_removed": "The authenticator app was removed from your Title CRM account.",
    "passkey_added": "A passkey was added to your Title CRM account.",
    "passkey_removed": "A passkey was removed from your Title CRM account.",
    "recovery_codes": "New recovery codes were made for your Title CRM account; the old ones no"
    " longer work.",
}
LAST = "Keep at least one passkey or authenticator: add another before removing this one."
MISMATCH = "That code does not match the new authenticator; check your phone's clock and try again."
INVALID = "That passkey could not be registered; try again from the start."
NOT_YOURS = "That passkey is not one of yours."
RECENT = "Your second factors changed moments ago; wait a minute before changing them again."


async def own_factors(ctx: RequestContext) -> SecondFactorsOut:
    account = signed_in_account(ctx)
    keys = await ctx.db.execute(
        select(Passkey.id, Passkey.name, Passkey.created_at, Passkey.last_used_at)
        .where(Passkey.account_id == account)
        .order_by(Passkey.created_at, Passkey.id)
    )
    left = await ctx.db.scalar(
        select(func.count()).where(
            RecoveryCode.account_id == account, RecoveryCode.used_at.is_(None)
        )
    )
    return SecondFactorsOut(
        authenticator=await _authenticator(ctx, account),
        passkeys=[PasskeyOut.model_validate(row._mapping) for row in keys],
        recovery_codes_left=left or 0,
    )


async def _authenticator(ctx: RequestContext, account: UUID) -> bool:
    return bool(
        await ctx.db.scalar(
            select(
                exists().where(
                    TotpCredential.account_id == account, TotpCredential.confirmed_at.is_not(None)
                )
            )
        )
    )


async def _passkeys(ctx: RequestContext, account: UUID, other_than: UUID | None = None) -> int:
    where = [Passkey.account_id == account]
    if other_than is not None:
        where.append(Passkey.id != other_than)
    return await ctx.db.scalar(select(func.count()).where(*where)) or 0


async def _passkeys_changeable(ctx: RequestContext, account: UUID) -> None:
    refusal = may_change_passkeys(bool(ctx.withheld), await _passkeys(ctx, account))
    if refusal is not None:
        raise refused(refusal)


async def _may_drop(ctx: RequestContext, account: UUID, keeps: bool) -> None:
    if keeps:
        return
    if ctx.second_factor_required or ctx.withheld:
        raise Conflict("auth.last_factor", LAST)
    await ctx.db.execute(delete(RecoveryCode).where(RecoveryCode.account_id == account))


async def _unhurried(ctx: RequestContext, account: UUID) -> None:
    if not may_send(await recent_emails(ctx, account, EmailKind.FACTORS_CHANGED), ctx.now):
        raise TooMany("auth.sent_recently", RECENT)


async def _changed(
    ctx: RequestContext, account: UUID, me: Row[Any], event: str, change: str
) -> None:
    await _unhurried(ctx, account)
    await revoke_links(ctx, account)
    await record(ctx, event, account)
    await emails.queue(
        ctx, account, EmailKind.FACTORS_CHANGED, me.email, name=me.name, change=CHANGES[change]
    )


async def start_authenticator(ctx: RequestContext) -> AuthenticatorSetup:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.start_authenticator")
    await lock_own(ctx, account)
    return await challenges.new_authenticator(ctx, account)


async def confirm_authenticator(ctx: RequestContext, code: str) -> SecondFactorsOut:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.add_authenticator")
    me = await lock_own(ctx, account)
    if not await challenges.confirm_seed(ctx, account, code):
        raise Invalid("auth.authenticator_mismatch", MISMATCH, fields={"code": MISMATCH})
    await _changed(ctx, account, me, "totp.enrolled", "authenticator_added")
    return await own_factors(ctx)


async def remove_authenticator(ctx: RequestContext) -> SecondFactorsOut:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.remove_authenticator")
    me = await lock_own(ctx, account)
    if not await _authenticator(ctx, account):
        raise NotFound("auth.no_authenticator", "This account has no authenticator app.")
    await _may_drop(
        ctx, account, keeps_a_factor(await _passkeys(ctx, account), authenticator=False)
    )
    await ctx.db.execute(delete(TotpCredential).where(TotpCredential.account_id == account))
    await _changed(ctx, account, me, "totp.removed", "authenticator_removed")
    return await own_factors(ctx)


async def passkey_options(ctx: RequestContext) -> dict[str, Any]:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    me = await lock_own(ctx, account)
    await _passkeys_changeable(ctx, account)
    known = await ctx.db.scalars(select(Passkey.credential_id).where(Passkey.account_id == account))
    options, challenge = registration(account, me.email, me.name, list(known))
    await ctx.db.execute(
        update(AccountSession)
        .where(AccountSession.id == ctx.session_id)
        .values(passkey_challenge=challenge)
    )
    return options


async def add_passkey(
    ctx: RequestContext, credential: dict[str, Any], name: str
) -> SecondFactorsOut:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.add_passkey")
    me = await lock_own(ctx, account)
    await _passkeys_changeable(ctx, account)
    challenge = await ctx.db.scalar(
        select(AccountSession.passkey_challenge)
        .where(AccountSession.id == ctx.session_id)
        .with_for_update()
    )
    if await _passkeys(ctx, account) >= MOST_PASSKEYS:
        raise Conflict("auth.too_many_passkeys", "Remove a passkey before adding another.")
    verified = None if challenge is None else registered(credential, challenge)
    if verified is None or await ctx.db.scalar(
        select(Passkey.id).where(Passkey.credential_id == verified[0])
    ):
        raise Invalid("auth.passkey_invalid", INVALID, fields={"credential": INVALID})
    await ctx.db.execute(
        update(AccountSession)
        .where(AccountSession.id == ctx.session_id)
        .values(passkey_challenge=None)
    )
    key, public_key, sign_count = verified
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
    await _changed(ctx, account, me, "passkey.added", "passkey_added")
    return await own_factors(ctx)


async def rename_passkey(ctx: RequestContext, passkey: UUID, name: str) -> SecondFactorsOut:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.rename_passkey")
    done = await ctx.db.scalar(
        update(Passkey)
        .where(Passkey.id == passkey, Passkey.account_id == account)
        .values(name=name)
        .returning(Passkey.id)
    )
    if done is None:
        raise NotFound("auth.passkey_not_found", NOT_YOURS)
    await record(ctx, "passkey.renamed", account)
    return await own_factors(ctx)


async def remove_passkey(ctx: RequestContext, passkey: UUID) -> SecondFactorsOut:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.remove_passkey")
    me = await lock_own(ctx, account)
    mine = select(Passkey.id).where(Passkey.id == passkey, Passkey.account_id == account)
    if await ctx.db.scalar(mine) is None:
        raise NotFound("auth.passkey_not_found", NOT_YOURS)
    await _passkeys_changeable(ctx, account)
    left = await _passkeys(ctx, account, passkey)
    await _may_drop(ctx, account, keeps_a_factor(left, await _authenticator(ctx, account)))
    await ctx.db.execute(delete(Passkey).where(Passkey.id == passkey))
    await _changed(ctx, account, me, "passkey.removed", "passkey_removed")
    return await own_factors(ctx)


async def replace_recovery_codes(ctx: RequestContext) -> RecoveryCodesOut:
    ctx.require_step_up()
    account = signed_in_account(ctx)
    await ctx.set_command("auth.replace_recovery_codes")
    me = await lock_own(ctx, account)
    await _unhurried(ctx, account)
    codes = await issue_recovery_codes(ctx, account)
    await emails.queue(
        ctx,
        account,
        EmailKind.FACTORS_CHANGED,
        me.email,
        name=me.name,
        change=CHANGES["recovery_codes"],
    )
    return RecoveryCodesOut(recovery_codes=codes)
