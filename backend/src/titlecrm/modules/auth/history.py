from datetime import timedelta
from typing import cast

from sqlalchemy import Select, and_, or_, select

from titlecrm.core.context import RequestContext
from titlecrm.modules.auth.flows import signed_in_account
from titlecrm.modules.auth.models import Account, SecurityEvent
from titlecrm.modules.auth.rules import HISTORY_DAYS
from titlecrm.modules.auth.schemas import HistoryFilter, SecurityEventOut, SecurityEventPage

type EventRows = Select[tuple[SecurityEvent, str | None, str | None]]
OWN_KINDS = (
    "sign_in.",
    "session.",
    "sessions.",
    "password",
    "totp.",
    "passkey.",
    "recovery",
    "second_factor",
    "email_change.",
    "invite.",
)


def with_names() -> EventRows:
    query = select(SecurityEvent, Account.email, Account.name).outerjoin(
        Account, Account.id == SecurityEvent.account_id
    )
    return cast(EventRows, query)


def page_of(query: EventRows, wanted: HistoryFilter) -> EventRows:
    if wanted.before_at is not None and wanted.before_id is not None:
        query = query.where(
            or_(
                SecurityEvent.created_at < wanted.before_at,
                and_(
                    SecurityEvent.created_at == wanted.before_at,
                    SecurityEvent.id < wanted.before_id,
                ),
            )
        )
    return query.order_by(SecurityEvent.created_at.desc(), SecurityEvent.id.desc()).limit(
        wanted.limit + 1
    )


async def events_page(ctx: RequestContext, query: EventRows, limit: int) -> SecurityEventPage:
    rows = (await ctx.db.execute(query)).all()
    shown = rows[:limit]
    more = len(rows) > limit and bool(shown)
    return SecurityEventPage(
        events=[
            SecurityEventOut(
                id=event.id,
                kind=event.kind,
                account_id=event.account_id,
                account_email=email,
                account_name=name,
                detail=event.detail,
                ip_address=None if event.ip_address is None else str(event.ip_address),
                device=event.device,
                session_id=event.session_id,
                request_id=event.request_id,
                at=event.created_at,
            )
            for event, email, name in shown
        ],
        next_before_at=shown[-1][0].created_at if more else None,
        next_before_id=shown[-1][0].id if more else None,
    )


async def own_history(ctx: RequestContext, wanted: HistoryFilter) -> SecurityEventPage:
    account = signed_in_account(ctx)
    query = with_names().where(
        SecurityEvent.account_id == account,
        SecurityEvent.created_at > ctx.now - timedelta(days=HISTORY_DAYS),
        or_(*(SecurityEvent.kind.startswith(prefix) for prefix in OWN_KINDS)),
    )
    return await events_page(ctx, page_of(query, wanted), wanted.limit)
