from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import update

from scripts.seed_base import Seeder, build, iso, scaled_clients, scaled_counties
from scripts.seed_data import (
    BASE_SHARES,
    DESIGN_NOW,
    HOLIDAYS,
    PRODUCTS,
    PROMISES,
    SPLITS,
    LinkSpec,
)
from titlecrm.core.context import RequestContext
from titlecrm.modules.clients import service as clients_service
from titlecrm.modules.clients.schemas import ClientCreate, ProductCreate, RateCardCreate
from titlecrm.modules.company import service as company_service
from titlecrm.modules.company.schemas import HolidayCreate
from titlecrm.modules.counties import service as counties_service
from titlecrm.modules.counties.models import CountyLink
from titlecrm.modules.counties.rules import LinkHealth
from titlecrm.modules.counties.schemas import CountyCreate, LinkCreate
from titlecrm.modules.sla import service as sla_service
from titlecrm.modules.sla.schemas import PromiseRuleCreate, SlaSettingsUpdate, SplitSet

HEALTH = {
    "unchecked": LinkHealth.UNCHECKED,
    "ok": LinkHealth.OK,
    "broken": LinkHealth.BROKEN,
    "moved": LinkHealth.MOVED,
    "auth": LinkHealth.LOGIN_REQUIRED,
    "slow": LinkHealth.SLOW,
}
SLOW_MS = 14000
FAST_MS = 420
CHECKED_AT = datetime(2026, 8, 1, 17, 30, tzinfo=UTC)
RATES_FROM = "2020-01-01"
BUFFER_BPS = 1000


def _shares(values: tuple[int, int, int, int, int]) -> dict[str, int]:
    names = ("search", "search_qc", "typing", "typing_qc", "rts")
    return dict(zip(names, values, strict=True))


async def _record_health(ctx: RequestContext, link: UUID, spec: LinkSpec, seed: Seeder) -> None:
    failing = spec.health not in {"ok", "unchecked"}
    await ctx.db.execute(
        update(CountyLink)
        .where(CountyLink.id == link)
        .values(
            last_status=HEALTH[spec.health],
            last_checked_at=None if spec.health == "unchecked" else seed.shifted(CHECKED_AT),
            status_since_at=seed.shifted(spec.since or DESIGN_NOW) if failing else None,
            last_ms=SLOW_MS if spec.health == "slow" else FAST_MS,
            last_error=spec.error,
        )
    )


async def company(seed: Seeder) -> None:
    for holiday in HOLIDAYS:
        await seed.call(
            None,
            None,
            company_service.add_holiday,
            build(HolidayCreate, day=iso(holiday.day), name=holiday.name, calendar="staff"),
        )
        seed.counts["holidays"] += 1


async def counties(seed: Seeder) -> None:
    for spec in scaled_counties(seed.options.scale):
        county = await seed.call(
            None,
            None,
            counties_service.add_county,
            build(CountyCreate, state=spec.state, name=spec.name, index_start_year=spec.index_year),
        )
        seed.counties[(spec.state, spec.name)] = county.id
        seed.counts["counties"] += 1
        for link in spec.links:
            if not link.url:
                continue
            made = await seed.call(
                None,
                None,
                counties_service.add_link,
                county.id,
                build(LinkCreate, kind=link.kind, url=link.url),
            )
            async with seed.open() as ctx:
                await _record_health(ctx, made.id, link, seed)
            seed.counts["county_links"] += 1


async def clients(seed: Seeder) -> None:
    for spec in scaled_clients(seed.options.scale):
        made = await seed.call(
            None,
            None,
            clients_service.create_client,
            build(
                ClientCreate,
                code=spec.code,
                name=spec.name,
                invoices_every_order=spec.every_order,
                payment_terms_days=spec.terms_days,
            ),
        )
        seed.clients[spec.code] = made.id
        seed.counts["clients"] += 1


async def products(seed: Seeder) -> None:
    for spec in PRODUCTS:
        made = await seed.call(
            None,
            None,
            clients_service.create_product,
            build(ProductCreate, code=spec.code, name=spec.name),
        )
        seed.products[spec.code] = made.id
        seed.counts["products"] += 1
        await seed.call(
            None,
            None,
            clients_service.create_rate_card,
            build(RateCardCreate, product_id=made.id, effective_from=RATES_FROM, amount=spec.fee),
        )
        seed.counts["rate_cards"] += 1


async def turnaround(seed: Seeder) -> None:
    wanted = {c.code for c in scaled_clients(seed.options.scale)}
    for rule in PROMISES:
        if rule.client and rule.client not in wanted:
            continue
        await seed.call(
            None,
            None,
            sla_service.create_promise_rule,
            build(
                PromiseRuleCreate,
                client_id=seed.clients[rule.client] if rule.client else None,
                product_id=seed.products[rule.product],
                promise_hours=rule.hours,
            ),
        )
        seed.counts["promise_rules"] += 1
    await seed.call(
        None,
        None,
        sla_service.change_settings,
        build(SlaSettingsUpdate, buffer_bps=BUFFER_BPS, shares=_shares(BASE_SHARES)),
    )
    for split in SPLITS:
        await seed.call(
            None,
            None,
            sla_service.set_split,
            build(SplitSet, product_id=seed.products[split.product], shares=_shares(split.shares)),
        )
        seed.counts["budget_splits"] += 1
