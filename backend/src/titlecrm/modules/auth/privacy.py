from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select, text, update

from titlecrm.core.context import RequestContext
from titlecrm.core.export import plain, plain_all, trim
from titlecrm.modules.auth.models import (
    Account,
    AccountLink,
    AccountSession,
    AccountStatus,
    AuthEmail,
    KnownDevice,
    LoginChallenge,
    Passkey,
    RecoveryCode,
    SecurityEvent,
    SignInGuard,
    TotpCredential,
)

PURGE = text("SELECT purge_logs(:kind, :before, :limit)")
ERASED_DOMAIN = "erased.invalid"
EVENTS_LIMIT = 1000


async def purge_expired(ctx: RequestContext, kind: str, before: datetime, limit: int) -> int:
    if kind == "security_events":
        return (
            await ctx.db.execute(PURGE, {"kind": kind, "before": before, "limit": limit})
        ).scalar_one()
    if kind == "auth_emails":
        model, old = AuthEmail, AuthEmail.created_at < before
    elif kind == "login_challenges":
        model, old = LoginChallenge, LoginChallenge.expires_at < before
    elif kind == "account_links":
        model, old = AccountLink, AccountLink.expires_at < before
    else:
        raise ValueError(f"auth keeps no {kind}")
    ids = select(model.id).where(old).order_by(model.created_at, model.id).limit(limit)
    gone = await ctx.db.scalars(delete(model).where(model.id.in_(ids)).returning(model.id))
    return len(gone.all())


async def export_account(ctx: RequestContext, account: UUID) -> dict[str, Any]:
    found = await ctx.db.get(Account, account)
    if found is None:
        return {}
    passkeys = await ctx.db.scalars(select(Passkey).where(Passkey.account_id == account))
    sessions = await ctx.db.scalars(
        select(AccountSession)
        .where(AccountSession.account_id == account)
        .order_by(AccountSession.created_at.desc())
        .limit(EVENTS_LIMIT + 1)
    )
    events = await ctx.db.scalars(
        select(SecurityEvent)
        .where(SecurityEvent.account_id == account)
        .order_by(SecurityEvent.created_at.desc(), SecurityEvent.id.desc())
        .limit(EVENTS_LIMIT + 1)
    )
    emails = await ctx.db.scalars(
        select(AuthEmail)
        .where(AuthEmail.account_id == account)
        .order_by(AuthEmail.created_at.desc())
        .limit(EVENTS_LIMIT + 1)
    )
    enrolled = await ctx.db.scalar(
        select(TotpCredential.id).where(
            TotpCredential.account_id == account, TotpCredential.confirmed_at.is_not(None)
        )
    )
    sessions, sessions_cut = trim(sessions, EVENTS_LIMIT)
    events, events_cut = trim(events, EVENTS_LIMIT)
    emails, emails_cut = trim(emails, EVENTS_LIMIT)
    return {
        "truncated": [
            name
            for name, cut in (
                ("sessions", sessions_cut),
                ("security_events", events_cut),
                ("emails", emails_cut),
            )
            if cut
        ],
        "account": plain(found, ("id", "email", "name", "status", "invited_at", "created_at")),
        "passkeys": plain_all(passkeys, ("name", "created_at", "last_used_at")),
        "authenticator_app": enrolled is not None,
        "sessions": plain_all(
            sessions,
            (
                "method",
                "created_at",
                "last_seen_at",
                "expires_at",
                "revoked_at",
                "ip_address",
                "device",
                "user_agent",
            ),
        ),
        "security_events": plain_all(events, ("kind", "created_at", "ip_address", "device")),
        "emails": plain_all(emails, ("kind", "to_address", "subject", "created_at", "sent_at")),
    }


async def anonymise_account(ctx: RequestContext, account: UUID) -> None:
    found = await ctx.db.scalar(select(Account).where(Account.id == account).with_for_update())
    if found is None:
        return
    for model in (
        Passkey,
        TotpCredential,
        RecoveryCode,
        KnownDevice,
        AccountSession,
        LoginChallenge,
        AccountLink,
        AuthEmail,
        SignInGuard,
    ):
        await ctx.db.execute(delete(model).where(model.account_id == account))
    await ctx.db.execute(
        update(Account)
        .where(Account.id == account)
        .values(
            email=f"erased-{account.hex}@{ERASED_DOMAIN}",
            name="Erased person",
            password_hash=None,
            status=AccountStatus.DISABLED,
        )
    )


async def rename_account(ctx: RequestContext, account: UUID, name: str) -> None:
    await ctx.db.execute(update(Account).where(Account.id == account).values(name=name))
