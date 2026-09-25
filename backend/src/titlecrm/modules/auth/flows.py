import hashlib
import json
import secrets
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import select, text, update

from titlecrm.core.context import RequestContext
from titlecrm.modules.auth.models import AccountSession, LoginChallenge
from titlecrm.modules.auth.rules import ABSOLUTE, CHALLENGE_LIFETIME, MOST_SESSIONS

RECORD = text("SELECT record_security_event(:tenant, :account, :kind, CAST(:detail AS jsonb))")


def new_token() -> tuple[str, bytes]:
    raw = secrets.token_urlsafe(32)
    return raw, digest(raw)


def digest(raw: str) -> bytes:
    return hashlib.sha256(raw.encode()).digest()


async def record(
    ctx: RequestContext, kind: str, account: UUID | None, detail: dict[str, Any] | None = None
) -> None:
    await ctx.db.execute(
        RECORD,
        {
            "tenant": ctx.tenant_id,
            "account": account,
            "kind": kind,
            "detail": json.dumps(detail or {}),
        },
    )


async def open_challenge(ctx: RequestContext, account: UUID) -> str:
    raw, hashed = new_token()
    ctx.db.add(
        LoginChallenge(
            tenant_id=ctx.tenant_id,
            account_id=account,
            token_hash=hashed,
            expires_at=ctx.now + CHALLENGE_LIFETIME,
        )
    )
    await ctx.db.flush()
    return raw


async def issue_session(
    ctx: RequestContext, account: UUID, method: str, user_agent: str | None
) -> str:
    raw, hashed = new_token()
    ctx.db.add(
        AccountSession(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            account_id=account,
            token_hash=hashed,
            method=method,
            last_seen_at=ctx.now,
            expires_at=ctx.now + ABSOLUTE,
            user_agent=user_agent,
        )
    )
    await ctx.db.flush()
    stale = (
        select(AccountSession.id)
        .where(AccountSession.account_id == account, AccountSession.revoked_at.is_(None))
        .order_by(AccountSession.created_at.desc(), AccountSession.id.desc())
        .offset(MOST_SESSIONS)
    )
    await ctx.db.execute(
        update(AccountSession).where(AccountSession.id.in_(stale)).values(revoked_at=ctx.now)
    )
    await record(ctx, "session.issued", account, {"method": method})
    return raw


async def revoke_session(ctx: RequestContext, session: UUID, account: UUID) -> None:
    await ctx.db.execute(
        update(AccountSession).where(AccountSession.id == session).values(revoked_at=ctx.now)
    )
    await record(ctx, "session.revoked", account)
