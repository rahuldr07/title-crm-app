from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.database import get_or_404
from titlecrm.core.errors import Conflict, Forbidden, NotFound
from titlecrm.modules.clients.loading import present
from titlecrm.modules.clients.models import Client, Product, RateCard
from titlecrm.modules.clients.queries import _find_client, _find_product, require_references
from titlecrm.modules.clients.schemas import (
    ClientCreate,
    ClientOut,
    ClientUpdate,
    ProductCreate,
    ProductOut,
    ProductUpdate,
    RateCardCreate,
    RateCardOut,
    RateCardUpdate,
)

DEFAULT_PRIORITY = Decimal("4.00")
DEFAULT_RUSH = Decimal("9.00")
DEAL_NEEDS_PRICING = "Setting a deal value needs the pricing permission."


def _deal_value_allowed(ctx: RequestContext) -> None:
    if "pricing" not in ctx.capabilities:
        raise Forbidden("permissions.missing", DEAL_NEEDS_PRICING)


async def _activate[T: (Client, Product)](ctx: RequestContext, found: T, active: bool) -> T:
    found.active = active
    await ctx.db.flush()
    return found


async def _rate_card(ctx: RequestContext, card_id: UUID) -> RateCard:
    return await get_or_404(
        ctx, RateCard, card_id, NotFound("clients.rate_not_found", "There is no such rate card.")
    )


async def create_client(ctx: RequestContext, body: ClientCreate) -> ClientOut:
    ctx.require("clients.manage")
    await ctx.set_command("clients.create")
    if body.deal_value is not None:
        _deal_value_allowed(ctx)
    return await add_client(ctx, body)


async def add_client(ctx: RequestContext, body: ClientCreate) -> ClientOut:
    made = await ctx.db.scalar(
        insert(Client)
        .values(
            tenant_id=ctx.tenant_id,
            **(body.model_dump(mode="json") | {"deal_value": body.deal_value}),
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "code"])
        .returning(Client)
    )
    if made is None:
        raise Conflict("clients.code_taken", "Another client already uses that code.")
    return present(ctx, made)


async def change_client(ctx: RequestContext, client_id: UUID, body: ClientUpdate) -> ClientOut:
    ctx.require("clients.manage")
    await ctx.set_command("clients.change")
    changes = body.model_dump(exclude_unset=True, mode="json")
    if "deal_value" in changes:
        _deal_value_allowed(ctx)
        changes["deal_value"] = body.deal_value
    found = await _find_client(ctx, client_id)
    for name, value in changes.items():
        setattr(found, name, value)
    await ctx.db.flush()
    return present(ctx, found)


async def remove_client(ctx: RequestContext, client_id: UUID) -> None:
    ctx.require("clients.manage")
    await ctx.set_command("clients.remove")
    found = await ctx.db.scalar(
        select(Client)
        .where(Client.id == client_id)
        .with_for_update(of=Client)
        .execution_options(populate_existing=True)
    )
    if found is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    name = found.name
    try:
        async with ctx.db.begin_nested():
            await ctx.db.delete(found)
            await ctx.db.flush()
    except IntegrityError as error:
        raise Conflict(
            "clients.in_use",
            f"{name} has orders, invoices, prices or other records on file, so it cannot"
            " be removed. Mark it inactive instead.",
        ) from error


async def set_client_active(ctx: RequestContext, client_id: UUID, active: bool) -> ClientOut:
    ctx.require("clients.manage")
    await ctx.set_command("clients.activate" if active else "clients.deactivate")
    return present(ctx, await _activate(ctx, await _find_client(ctx, client_id), active))


async def create_product(ctx: RequestContext, body: ProductCreate) -> ProductOut:
    ctx.require("clients.manage")
    await ctx.set_command("clients.create_product")
    made = await ctx.db.scalar(
        insert(Product)
        .values(tenant_id=ctx.tenant_id, **body.model_dump())
        .on_conflict_do_nothing(index_elements=["tenant_id", "code"])
        .returning(Product)
    )
    if made is None:
        raise Conflict("clients.product_code_taken", "Another product already uses that code.")
    return ProductOut.model_validate(made)


async def change_product(ctx: RequestContext, product_id: UUID, body: ProductUpdate) -> ProductOut:
    ctx.require("clients.manage")
    await ctx.set_command("clients.change_product")
    found = await _find_product(ctx, product_id)
    found.name = body.name
    await ctx.db.flush()
    return ProductOut.model_validate(found)


async def set_product_active(ctx: RequestContext, product_id: UUID, active: bool) -> ProductOut:
    ctx.require("clients.manage")
    await ctx.set_command("clients.activate_product" if active else "clients.deactivate_product")
    return ProductOut.model_validate(
        await _activate(ctx, await _find_product(ctx, product_id), active)
    )


async def create_rate_card(ctx: RequestContext, body: RateCardCreate) -> RateCardOut:
    ctx.require("rates.manage")
    await ctx.set_command("rates.create")
    await require_references(ctx, body.client_id, body.product_id)
    made = await ctx.db.scalar(
        insert(RateCard)
        .values(
            tenant_id=ctx.tenant_id,
            client_id=body.client_id,
            product_id=body.product_id,
            effective_from=body.effective_from,
            amount=body.amount,
            priority_surcharge=body.priority_surcharge
            if body.priority_surcharge is not None
            else DEFAULT_PRIORITY,
            rush_surcharge=body.rush_surcharge if body.rush_surcharge is not None else DEFAULT_RUSH,
        )
        .on_conflict_do_nothing(
            index_elements=["tenant_id", "client_id", "product_id", "effective_from"]
        )
        .returning(RateCard)
    )
    if made is None:
        raise Conflict(
            "clients.rate_exists", "A rate card for that client, product and day already exists."
        )
    return RateCardOut.model_validate(made)


async def change_rate_card(ctx: RequestContext, card_id: UUID, body: RateCardUpdate) -> RateCardOut:
    ctx.require("rates.manage")
    await ctx.set_command("rates.change")
    found = await _rate_card(ctx, card_id)
    for name, value in body.model_dump(exclude_none=True).items():
        setattr(found, name, value)
    await ctx.db.flush()
    return RateCardOut.model_validate(found)


async def remove_rate_card(ctx: RequestContext, card_id: UUID) -> None:
    ctx.require("rates.manage")
    await ctx.set_command("rates.remove")
    found = await _rate_card(ctx, card_id)
    await ctx.db.delete(found)
