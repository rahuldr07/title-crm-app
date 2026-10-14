from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.notifications import queries, service
from titlecrm.modules.notifications.schemas import (
    MarkedRead,
    NotificationFilter,
    NotificationOut,
    NotificationPage,
    PreferenceOut,
    PreferencesChange,
    UnreadCount,
)

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("")
async def list_notifications(
    wanted: Annotated[NotificationFilter, fastapi.Query()], ctx: Query
) -> NotificationPage:
    return await queries.notifications(ctx, wanted)


@router.get("/unread-count")
async def unread_count(ctx: Query) -> UnreadCount:
    return await queries.unread_count(ctx)


@router.get("/preferences")
async def get_preferences(ctx: Query) -> list[PreferenceOut]:
    return await queries.preferences(ctx)


@router.post("/preferences/change")
async def change_preferences(body: PreferencesChange, ctx: Command) -> list[PreferenceOut]:
    return await service.change_preferences(ctx, body)


@router.post("/read-all")
async def mark_all_read(ctx: Command) -> MarkedRead:
    return await service.mark_all_read(ctx)


@router.post("/{notification_id:uuid}/read")
async def mark_read(notification_id: UUID, ctx: Command) -> NotificationOut:
    return await service.mark_read(ctx, notification_id)
