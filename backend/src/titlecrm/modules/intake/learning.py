from collections.abc import Collection
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.clients import client_contacts
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.models import AliasKind, IntakeAlias, IntakeDraft

KINDS = {
    "client_id": AliasKind.CLIENT_ADDRESS,
    "product_id": AliasKind.PRODUCT,
    "county_id": AliasKind.COUNTY,
}


async def known(ctx: RequestContext) -> list[rules.Learned]:
    rows = await ctx.db.scalars(
        select(IntakeAlias).order_by(IntakeAlias.created_at, IntakeAlias.id)
    )
    return [
        rules.Learned(row.kind, row.client_id, row.text, row.target_id, row.learned_from_draft_id)
        for row in rows
    ]


async def _texts(ctx: RequestContext, draft: IntakeDraft, kind: AliasKind) -> list[str]:
    said: list[str] = []
    if kind is AliasKind.CLIENT_ADDRESS:
        billing = {
            c.billing_email.casefold() for c in await client_contacts(ctx) if c.billing_email
        }
        address = draft.ordered_by_address
        if address and address.casefold() not in billing:
            said.append(address)
    elif draft.client_id is not None:
        said = draft.said.get(kind.value, [])
    return list(dict.fromkeys(filter(None, map(rules.normal, said))))


async def learn(ctx: RequestContext, draft: IntakeDraft, names: Collection[str]) -> list[str]:
    learned: list[str] = []
    for name in names:
        kind = KINDS[name]
        target = getattr(draft, name)
        texts = await _texts(ctx, draft, kind)
        for text in texts:
            await ctx.db.execute(
                insert(IntakeAlias)
                .values(
                    tenant_id=ctx.tenant_id,
                    kind=kind,
                    client_id=None if kind is AliasKind.CLIENT_ADDRESS else draft.client_id,
                    text=text,
                    target_id=target,
                    learned_from_draft_id=draft.id,
                    by_id=ctx.user_id,
                )
                .on_conflict_do_update(
                    index_elements=["tenant_id", "kind", "client_id", "text"],
                    set_={
                        "target_id": target,
                        "learned_from_draft_id": draft.id,
                        "by_id": ctx.user_id,
                        "updated_at": func.now(),
                    },
                )
            )
        if texts:
            learned.append(name)
    return learned


async def remove_alias(ctx: RequestContext, alias_id: UUID) -> None:
    ctx.require("clients.manage")
    await ctx.set_command("intake.remove_alias")
    removed = await ctx.db.scalar(
        delete(IntakeAlias).where(IntakeAlias.id == alias_id).returning(IntakeAlias.id)
    )
    if removed is None:
        raise NotFound("intake.alias_not_found", "There is no such learned name.")
