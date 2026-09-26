from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.schemas import Text
from titlecrm.modules.permissions import queries, service
from titlecrm.modules.permissions.schemas import (
    AccountPermissionsOut,
    HolderOut,
    PermissionChangeCreate,
    PermissionChangeOut,
    PermissionImpactPreview,
)

router = APIRouter(prefix="/api/permissions", tags=["permissions"])


@router.get("/capabilities/{capability}/holders")
async def holders(capability: Annotated[Text, Path(max_length=100)], ctx: Query) -> list[HolderOut]:
    return await queries.holders(ctx, capability)


@router.get("/accounts/{account_id}")
async def account_permissions(account_id: UUID, ctx: Query) -> AccountPermissionsOut:
    return await queries.account_permissions(ctx, account_id)


@router.post("/changes/preview")
async def preview_change(body: PermissionChangeCreate, ctx: Command) -> PermissionImpactPreview:
    return await service.preview_change(ctx, body)


@router.post("/changes", status_code=201)
async def change_permissions(body: PermissionChangeCreate, ctx: Command) -> PermissionChangeOut:
    return await service.change_permissions(ctx, body)
