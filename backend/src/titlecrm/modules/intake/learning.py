from collections.abc import Collection
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.auth import company_emails
from titlecrm.modules.clients import client_contacts
from titlecrm.modules.counties import county_names
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.models import AliasKind, IntakeAlias, IntakeDraft, IntakeMessage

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
        rules.Learned(
            row.id, row.kind, row.client_id, row.text, row.target_id, row.learned_from_draft_id
        )
        for row in rows
    ]


async def _address(ctx: RequestContext, draft: IntakeDraft) -> list[str]:
    address = draft.ordered_by_address
    if not address or address.casefold() in await company_emails(ctx):
        return []
    clients = [
        rules.ClientFact(c.id, c.code, c.name, c.billing_email) for c in await client_contacts(ctx)
    ]
    return [] if rules.client_of(address.casefold(), clients) else [rules.normal(address)]


async def _said(
    ctx: RequestContext, draft: IntakeDraft, name: str, kind: AliasKind, previous: dict[str, Any]
) -> list[str]:
    said = draft.said.get(kind.value, [])
    source = previous.get(name, {}).get("source")
    quote = source.get("quote") if isinstance(source, dict) else None
    if isinstance(quote, str):
        held = rules.normal(quote)
        said = [text for text in said if rules.normal(text) in held]
    elif len(said) != 1:
        return []
    if kind is AliasKind.COUNTY:
        counties = [rules.CountyFact(c.id, c.state, c.name) for c in await county_names(ctx)]
        states = {c.state for c in counties}
        said = [
            text
            for text in said
            if not any(rules.county_named(text, counties, state) for state in states)
        ]
    return said


async def _texts(
    ctx: RequestContext, draft: IntakeDraft, name: str, previous: dict[str, Any]
) -> list[str]:
    kind = KINDS[name]
    if kind is AliasKind.CLIENT_ADDRESS:
        return await _address(ctx, draft)
    if draft.client_id is None:
        return []
    said = await _said(ctx, draft, name, kind, previous)
    return list(dict.fromkeys(filter(None, map(rules.normal, said))))


async def learn(
    ctx: RequestContext,
    draft: IntakeDraft,
    previous: dict[str, Any],
    names: Collection[str],
) -> tuple[list[str], list[str]]:
    message = await ctx.db.get_one(IntakeMessage, draft.message_id)
    learned: list[str] = []
    forgotten: list[str] = []
    for name in names:
        kind = KINDS[name]
        address = kind is AliasKind.CLIENT_ADDRESS
        target = getattr(draft, name)
        texts = await _texts(ctx, draft, name, previous)
        for text in texts:
            if address:
                held = await ctx.db.scalar(
                    select(IntakeAlias.target_id).where(
                        IntakeAlias.kind == kind, IntakeAlias.text == text
                    )
                )
                if held is not None and held != target:
                    await ctx.db.execute(
                        delete(IntakeAlias).where(
                            IntakeAlias.kind == kind, IntakeAlias.text == text
                        )
                    )
                    forgotten.append(text)
                    continue
            via = (
                None
                if not address
                else "sender"
                if text == rules.normal(message.from_address)
                else "forward"
            )
            dmarc = (
                None
                if not address
                else message.dmarc
                if message.provider == "resend"
                else "unknown"
            )
            await ctx.db.execute(
                insert(IntakeAlias)
                .values(
                    tenant_id=ctx.tenant_id,
                    kind=kind,
                    client_id=None if address else draft.client_id,
                    text=text,
                    target_id=target,
                    learned_from_draft_id=draft.id,
                    by_id=ctx.user_id,
                    learned_via=via,
                    learned_dmarc=dmarc,
                )
                .on_conflict_do_update(
                    index_elements=["tenant_id", "kind", "client_id", "text"],
                    set_={
                        "target_id": target,
                        "learned_from_draft_id": draft.id,
                        "by_id": ctx.user_id,
                        "learned_via": via,
                        "learned_dmarc": dmarc,
                        "updated_at": func.now(),
                    },
                )
            )
            if name not in learned:
                learned.append(name)
    return learned, forgotten


async def remove_alias(ctx: RequestContext, alias_id: UUID) -> None:
    ctx.require("clients.manage")
    await ctx.set_command("intake.remove_alias")
    removed = await ctx.db.scalar(
        delete(IntakeAlias).where(IntakeAlias.id == alias_id).returning(IntakeAlias.id)
    )
    if removed is None:
        raise NotFound("intake.alias_not_found", "There is no such learned name.")
