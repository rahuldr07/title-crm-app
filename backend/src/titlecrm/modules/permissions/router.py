from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Path

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.schemas import Text
from titlecrm.modules.permissions import queries, service
from titlecrm.modules.permissions.schemas import (
    AccountPermissionsOut,
    CapabilityOut,
    CatalogueOut,
    ChangeEntryOut,
    ChangeFilter,
    HolderOut,
    PermissionChangeCreate,
    PermissionChangeOut,
    PermissionImpactPreview,
    RoleCreate,
    RoleOut,
    RoleUpdate,
)

router = APIRouter(prefix="/api/permissions", tags=["permissions"])


@router.get("/capabilities/{capability}/holders")
async def holders(capability: Annotated[Text, Path(max_length=100)], ctx: Query) -> list[HolderOut]:
    return await queries.holders(ctx, capability)


@router.get("/accounts/{account_id:uuid}")
async def account_permissions(account_id: UUID, ctx: Query) -> AccountPermissionsOut:
    return await queries.account_permissions(ctx, account_id)


@router.post("/changes/preview")
async def preview_change(body: PermissionChangeCreate, ctx: Command) -> PermissionImpactPreview:
    return await service.preview_change(ctx, body)


@router.post("/changes", status_code=201)
async def change_permissions(body: PermissionChangeCreate, ctx: Command) -> PermissionChangeOut:
    return await service.change_permissions(ctx, body)


@router.get("/roles")
async def roles(ctx: Query) -> list[RoleOut]:
    return await queries.roles(ctx)


@router.post("/roles/add", status_code=201)
async def create_role(body: RoleCreate, ctx: Command) -> RoleOut:
    return await service.create_role(ctx, body)


@router.post("/roles/{role_id:uuid}/change")
async def change_role(role_id: UUID, body: RoleUpdate, ctx: Command) -> RoleOut:
    return await service.change_role(ctx, role_id, body)


@router.post("/roles/{role_id:uuid}/remove", status_code=204)
async def remove_role(role_id: UUID, ctx: Command) -> None:
    await service.remove_role(ctx, role_id)


@router.get(
    "/catalogue",
    response_model_exclude_none=True,
    openapi_extra={"x-catalogue": queries.CATALOGUE.model_dump(mode="json", exclude_none=True)},
)
async def catalogue(ctx: Query) -> CatalogueOut:
    return await queries.catalogue(ctx)


@router.get("/capabilities")
async def capabilities(ctx: Query) -> list[CapabilityOut]:
    return await queries.capabilities(ctx)


@router.get("/changes/history")
async def changes(
    wanted: Annotated[ChangeFilter, fastapi.Query()], ctx: Query
) -> list[ChangeEntryOut]:
    return await queries.changes(ctx, wanted)
