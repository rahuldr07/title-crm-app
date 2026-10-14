from sqlalchemy import and_, func, or_, select

from titlecrm.core.context import RequestContext
from titlecrm.modules.notifications import rules
from titlecrm.modules.notifications.delivery import saved_channels
from titlecrm.modules.notifications.models import Notification
from titlecrm.modules.notifications.rules import Kind
from titlecrm.modules.notifications.schemas import (
    NotificationFilter,
    NotificationOut,
    NotificationPage,
    PreferenceOut,
    UnreadCount,
)


async def _unread_total(ctx: RequestContext) -> int:
    return (
        await ctx.db.scalar(
            select(func.count()).where(
                Notification.account_id == ctx.user_id, Notification.read_at.is_(None)
            )
        )
        or 0
    )


async def notifications(ctx: RequestContext, wanted: NotificationFilter) -> NotificationPage:
    ctx.require("notifications.own")
    query = select(Notification).where(Notification.account_id == ctx.user_id)
    if wanted.unread_only:
        query = query.where(Notification.read_at.is_(None))
    if wanted.before_at is not None and wanted.before_id is not None:
        query = query.where(
            or_(
                Notification.created_at < wanted.before_at,
                and_(
                    Notification.created_at == wanted.before_at,
                    Notification.id < wanted.before_id,
                ),
            )
        )
    rows = list(
        await ctx.db.scalars(
            query.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(
                wanted.limit + 1
            )
        )
    )
    shown = rows[: wanted.limit]
    more = len(rows) > wanted.limit
    return NotificationPage(
        items=[NotificationOut.model_validate(row) for row in shown],
        unread_count=await _unread_total(ctx),
        next_before_at=shown[-1].created_at if more else None,
        next_before_id=shown[-1].id if more else None,
    )


async def unread_count(ctx: RequestContext) -> UnreadCount:
    ctx.require("notifications.own")
    return UnreadCount(count=await _unread_total(ctx))


async def preferences(ctx: RequestContext) -> list[PreferenceOut]:
    ctx.require("notifications.own")
    saved = await saved_channels(ctx, [ctx.user_id] if ctx.user_id else [])
    out: list[PreferenceOut] = []
    for kind in Kind:
        chosen = rules.channels(kind, saved.get((ctx.user_id, kind)) if ctx.user_id else None)
        out.append(
            PreferenceOut(
                kind=kind, label=rules.LABELS[kind], in_app=chosen.in_app, email=chosen.email
            )
        )
    return out
