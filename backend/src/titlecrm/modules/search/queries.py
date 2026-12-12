from collections.abc import Awaitable, Callable, Collection, Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.words import FEWEST_LETTERS, search_words, words
from titlecrm.modules.clients import ClientName, billing_clients, clients_starting
from titlecrm.modules.company import staff_zone
from titlecrm.modules.counties import CountyName, counties_starting
from titlecrm.modules.intake import lenders_starting
from titlecrm.modules.invoices import InvoiceHit, InvoiceHits, search_invoices
from titlecrm.modules.leads import LeadName, leads_starting
from titlecrm.modules.leave import on_leave_seen
from titlecrm.modules.orders import (
    Named,
    OrderHit,
    OrderHits,
    OrderSearch,
    search_orders,
    visible_order_ids,
)
from titlecrm.modules.search.rules import corrections, day_of, together
from titlecrm.modules.search.schemas import (
    ClientHitOut,
    ClientHitsOut,
    CountyHitOut,
    CountyHitsOut,
    InvoiceHitOut,
    InvoiceHitsOut,
    OrderHitOut,
    OrderHitsOut,
    PersonHitOut,
    PersonHitsOut,
    ProspectHitOut,
    ProspectHitsOut,
    SearchCorrectionOut,
    SearchFilter,
    SearchHolderOut,
    SearchOut,
)
from titlecrm.modules.staff import PersonName, department_names, people_starting

LIMIT = 5


@dataclass(frozen=True, slots=True)
class Group[V]:
    total: int
    found: Mapping[UUID, V]


@dataclass(frozen=True, slots=True)
class Found:
    orders: Group[OrderHit] | None
    people: Group[PersonName] | None
    clients: Group[ClientName] | None
    prospects: Group[LeadName] | None
    counties: Group[CountyName] | None
    invoices: Group[InvoiceHit] | None
    billed: Mapping[UUID, str]


def _allowed(ctx: RequestContext, *keys: str) -> bool:
    return all(key in ctx.capabilities for key in keys)


async def _each[V](said: Iterable[str], fetch: Callable[[str], Awaitable[V]]) -> dict[str, V]:
    return {word: await fetch(word) for word in dict.fromkeys(said)}


def _whole[V](found: Mapping[UUID, V]) -> Group[V]:
    return Group(len(found), found)


async def _seen(ctx: RequestContext, ids: Collection[UUID]) -> set[UUID]:
    if not ids:
        return set()
    seen = (await visible_order_ids(ctx)).subquery()
    return set(await ctx.db.scalars(select(seen.c.id).where(seen.c.id.in_(ids))))


async def _holder(ctx: RequestContext, name: str) -> SearchHolderOut | None:
    found = together([await people_starting(ctx, w) for w in dict.fromkeys(search_words(name))])
    named = sorted((p.full_name, p.account_id) for p in found.values() if p.account_id is not None)
    return SearchHolderOut(id=named[0][1], name=named[0][0]) if named else None


async def _find(
    ctx: RequestContext,
    wanted: SearchFilter,
    holder: SearchHolderOut | None,
    today: date,
    fuzzy: bool,
) -> Found:
    said = search_words(wanted.q)
    rest = said if wanted.rest is None else search_words(wanted.rest)
    orders = _allowed(ctx, "orders.view")
    billing = _allowed(ctx, "invoices.view", "pricing")
    clients = await _each(
        [*(said if billing or _allowed(ctx, "clients.view") else ()), *(rest if orders else ())],
        lambda w: clients_starting(ctx, w, fuzzy),
    )
    counties = await _each(
        [*(said if _allowed(ctx, "counties.view") else ()), *(rest if orders else ())],
        lambda w: counties_starting(ctx, w, fuzzy),
    )
    lenders = await _each(rest if orders else (), lambda w: lenders_starting(ctx, w, fuzzy))
    people = await _each(
        said if _allowed(ctx, "people.view") else (), lambda w: people_starting(ctx, w, fuzzy)
    )
    leads = await _each(
        said if _allowed(ctx, "leads.view") else (), lambda w: leads_starting(ctx, w, fuzzy)
    )
    seen = await _seen(ctx, {order for found in lenders.values() for order in found})
    order_hits: OrderHits | None = None
    if orders and wanted.holder is not None and holder is None:
        order_hits = OrderHits(0, ())
    elif orders:
        order_hits = await search_orders(
            ctx,
            OrderSearch(
                words=rest,
                text=wanted.q if wanted.rest is None else wanted.rest,
                rush=wanted.rush,
                due=wanted.due,
                received=None if wanted.received is None else day_of(wanted.received, today),
                with_=wanted.with_,
                holder=None if holder is None else holder.id,
                stages=tuple(wanted.stage),
                named={
                    w: Named(
                        {i: c.name for i, c in clients[w].items()},
                        {i: c.name for i, c in counties[w].items()},
                        {i: lender for i, lender in lenders[w].items() if i in seen},
                    )
                    for w in rest
                },
                limit=LIMIT,
                fuzzy=fuzzy,
            ),
        )
    invoices: InvoiceHits | None = (
        await search_invoices(ctx, wanted.q, list(together([clients[w] for w in said])), LIMIT)
        if billing
        else None
    )
    billed: dict[UUID, str] = (
        {
            i: c.name
            for i, c in (await billing_clients(ctx, {h.client_id for h in invoices.hits})).items()
        }
        if invoices
        else {}
    )
    return Found(
        orders=None
        if order_hits is None
        else Group(order_hits.total, {hit.id: hit for hit in order_hits.hits}),
        people=_whole(together([people[w] for w in said]))
        if _allowed(ctx, "people.view")
        else None,
        clients=_whole(together([clients[w] for w in said]))
        if _allowed(ctx, "clients.view")
        else None,
        prospects=_whole(together([leads[w] for w in said]))
        if _allowed(ctx, "leads.view")
        else None,
        counties=_whole(together([counties[w] for w in said]))
        if _allowed(ctx, "counties.view")
        else None,
        invoices=None
        if invoices is None
        else Group(invoices.total, {hit.id: hit for hit in invoices.hits}),
        billed=billed,
    )


def _keep[V](
    group: Group[V] | None,
    texts: Callable[[V], Iterable[str | None]],
    keep: Callable[[Iterable[str | None]], bool],
) -> Group[V] | None:
    return (
        None if group is None else _whole({k: v for k, v in group.found.items() if keep(texts(v))})
    )


def _order_texts(hit: OrderHit) -> list[str]:
    return [hit.number, hit.street, hit.city, hit.client_name, *(why.value for why in hit.why)]


def _narrow(found: Found, keep: Callable[[Iterable[str | None]], bool]) -> Found:
    return Found(
        orders=_keep(found.orders, _order_texts, keep),
        people=_keep(found.people, lambda person: [person.full_name], keep),
        clients=_keep(found.clients, lambda client: [client.name, client.code], keep),
        prospects=_keep(found.prospects, lambda lead: [lead.company_name, lead.contact], keep),
        counties=_keep(found.counties, lambda county: [county.name], keep),
        invoices=_keep(
            found.invoices, lambda hit: [hit.number, found.billed.get(hit.client_id)], keep
        ),
        billed=found.billed,
    )


def _texts(found: Found) -> list[str]:
    seen: list[str] = []

    def note(said: Iterable[str | None]) -> bool:
        seen.extend(text for text in said if text)
        return True

    _narrow(found, note)
    return seen


def _empty(found: Found) -> bool:
    groups = (
        found.orders,
        found.people,
        found.clients,
        found.prospects,
        found.counties,
        found.invoices,
    )
    return all(group is None or group.total == 0 for group in groups)


def _first[V](group: Group[V], name: Callable[[V], str], word: str) -> list[tuple[UUID, V]]:
    return sorted(
        group.found.items(),
        key=lambda item: (not name(item[1]).lower().startswith(word), name(item[1]), item[0]),
    )[:LIMIT]


async def _people(
    ctx: RequestContext, group: Group[PersonName], today: date, word: str
) -> PersonHitsOut:
    first = _first(group, lambda person: person.full_name, word)
    departments = await department_names(ctx, {d for _, p in first for d in p.department_ids})
    away = (
        await on_leave_seen(ctx, [member for member, _ in first], today)
        if _allowed(ctx, "leave.view") or _allowed(ctx, "leave.approve")
        else None
    )
    return PersonHitsOut(
        total=group.total,
        hits=[
            PersonHitOut(
                id=member,
                name=person.full_name,
                departments=sorted(
                    departments[d] for d in person.department_ids if d in departments
                ),
                on_leave_today=None if away is None else away.get(member),
                account_id=person.account_id,
            )
            for member, person in first
        ],
    )


async def search(ctx: RequestContext, wanted: SearchFilter) -> SearchOut:
    ctx.require_member()
    today = local_date(ctx.now, zone(await staff_zone(ctx)))
    holder = (
        await _holder(ctx, wanted.holder)
        if wanted.holder is not None and _allowed(ctx, "orders.view")
        else None
    )
    found = await _find(ctx, wanted, holder, today, fuzzy=False)
    typed = list(dict.fromkeys([*search_words(wanted.q), *search_words(wanted.rest or "")]))
    corrected: list[tuple[str, str]] = []
    word = next(iter(search_words(wanted.q)), "")
    if _empty(found) and any(len(w) >= FEWEST_LETTERS and w.isalpha() for w in typed):
        loose = await _find(ctx, wanted, holder, today, fuzzy=True)
        reads = {read for _, read in corrections(typed, _texts(loose))}
        found = _narrow(loose, lambda said: any(w in reads for t in said if t for w in words(t)))
        corrected = corrections(typed, _texts(found))
    return SearchOut(
        orders=None
        if found.orders is None
        else OrderHitsOut(
            total=found.orders.total,
            hits=[
                OrderHitOut.model_validate(hit, from_attributes=True)
                for hit in found.orders.found.values()
            ],
        ),
        people=None if found.people is None else await _people(ctx, found.people, today, word),
        clients=None
        if found.clients is None
        else ClientHitsOut(
            total=found.clients.total,
            hits=[
                ClientHitOut(id=i, name=c.name, code=c.code, active=c.active)
                for i, c in _first(found.clients, lambda client: client.name, word)
            ],
        ),
        prospects=None
        if found.prospects is None
        else ProspectHitsOut(
            total=found.prospects.total,
            hits=[
                ProspectHitOut(
                    id=i, company_name=lead.company_name, contact=lead.contact, status=lead.status
                )
                for i, lead in _first(found.prospects, lambda lead: lead.company_name, word)
            ],
        ),
        counties=None
        if found.counties is None
        else CountyHitsOut(
            total=found.counties.total,
            hits=[
                CountyHitOut(id=i, name=c.name, state=c.state)
                for i, c in _first(found.counties, lambda county: county.name, word)
            ],
        ),
        invoices=None
        if found.invoices is None
        else InvoiceHitsOut(
            total=found.invoices.total,
            hits=[
                InvoiceHitOut(
                    id=hit.id,
                    number=hit.number,
                    client_name=found.billed.get(hit.client_id, ""),
                    period_month=hit.period_month,
                    status=hit.status,
                    total=hit.total,
                )
                for hit in found.invoices.found.values()
            ],
        ),
        holder=holder,
        corrected=[SearchCorrectionOut(typed=word, read=read) for word, read in corrected],
    )
