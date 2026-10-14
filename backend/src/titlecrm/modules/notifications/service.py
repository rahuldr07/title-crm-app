from uuid import UUID

from sqlalchemy import func, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.notifications import queries
from titlecrm.modules.notifications.models import Notification, NotificationPreference
from titlecrm.modules.notifications.schemas import (
    MarkedRead,
    NotificationOut,
    PreferenceOut,
    PreferencesChange,
)


async def mark_read(ctx: RequestContext, notification_id: UUID) -> NotificationOut:
    ctx.require("notifications.own")
    found = await ctx.db.scalar(
        update(Notification)
        .where(Notification.id == notification_id, Notification.account_id == ctx.user_id)
        .values(read_at=func.coalesce(Notification.read_at, ctx.now))
        .returning(Notification)
    )
    if found is None:
        raise NotFound("notifications.not_found", "There is no such notification.")
    return NotificationOut.model_validate(found)


async def mark_all_read(ctx: RequestContext) -> MarkedRead:
    ctx.require("notifications.own")
    done = await ctx.db.scalars(
        update(Notification)
        .where(Notification.account_id == ctx.user_id, Notification.read_at.is_(None))
        .values(read_at=ctx.now)
        .returning(Notification.id)
    )
    return MarkedRead(updated=len(list(done)))


async def change_preferences(ctx: RequestContext, body: PreferencesChange) -> list[PreferenceOut]:
    ctx.require("notifications.own")
    await ctx.set_command("notifications.change_preferences")
    for item in {item.kind: item for item in body.items}.values():
        statement = insert(NotificationPreference).values(
            tenant_id=ctx.tenant_id,
            account_id=ctx.user_id,
            kind=item.kind,
            in_app=item.in_app,
            email=item.email,
        )
        await ctx.db.execute(
            statement.on_conflict_do_update(
                index_elements=["tenant_id", "account_id", "kind"],
                set_={"in_app": item.in_app, "email": item.email, "updated_at": ctx.now},
            )
        )
    return await queries.preferences(ctx)
