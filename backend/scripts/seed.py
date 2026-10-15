import argparse
import asyncio
import os
import sys
from datetime import UTC, datetime
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from scripts import seed_catalog, seed_extras, seed_history, seed_orders, seed_people
from scripts.seed_base import SCALES, Options, Seeder, build, scaled_staff
from scripts.seed_data import ADMIN_KEY
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import create_engine, transaction
from titlecrm.metadata import load
from titlecrm.modules.company import queries as company_queries
from titlecrm.modules.company import service as company_service
from titlecrm.modules.company.schemas import CompanyUpdate
from titlecrm.modules.permissions import queries as permission_queries
from titlecrm.modules.tenants.models import Tenant
from titlecrm.provision import NewCompany, provision

DEFAULT_SLUG = "keystone"
DEFAULT_NAME = "Keystone Abstract"
DEFAULT_DOMAIN = "keystone.example"
DEFAULT_PHRASE = "lantern orbit mangrove quietly"
DEFAULT_ADMIN = "Harry Whitfield"
PHRASE_VARIABLE = "TITLECRM_SEED_PASSWORD"
NAMESPACE = uuid5(NAMESPACE_URL, "https://titlecrm.example/seed")
SEATS = 50
HOME_STATE = "PA"
STEPS = (
    ("company", seed_catalog.company),
    ("departments", seed_people.departments),
    ("staff", seed_people.staff),
    ("sign-ins", seed_people.sign_ins),
    ("counties", seed_catalog.counties),
    ("clients", seed_catalog.clients),
    ("products and rates", seed_catalog.products),
    ("turnaround", seed_catalog.turnaround),
    ("current orders", seed_orders.current_work),
    ("order history and invoices", seed_history.history),
    ("leads", seed_extras.leads),
    ("attendance", seed_extras.attendance),
)


class Refused(Exception):
    pass


def tenant_id_for(slug: str) -> UUID:
    return uuid5(NAMESPACE, slug)


SAFE_ENVIRONMENTS = frozenset({"development", "test", "staging"})


def refuse_unsafe(environment: str, allow: bool = False) -> None:
    if environment not in SAFE_ENVIRONMENTS and not allow:
        raise Refused(
            f"The seed runs only in development, test or staging, not {environment}; "
            "pass --allow to override."
        )


async def existing(engine: AsyncEngine, tenant: UUID, slug: str) -> str | None:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("seed.check"), tenant_id=tenant)
    async with transaction(engine, ctx, read_only=True) as scoped:
        found = await scoped.db.scalar(select(Tenant.slug).where(Tenant.id == tenant))
        if found is None:
            return None
        if found != slug:
            return "elsewhere"
        scoped_ctx = RequestContext(
            scope=Scope.TENANT,
            actor=SystemActor("seed.check"),
            tenant_id=tenant,
            capabilities=frozenset({"company.view"}),
        )
    async with transaction(engine, scoped_ctx, read_only=True) as scoped:
        profile = await company_queries.company(scoped)
    return "done" if profile.home_state else "partial"


async def all_capabilities(engine: AsyncEngine, tenant: UUID) -> frozenset[str]:
    ctx = RequestContext(
        scope=Scope.TENANT,
        actor=SystemActor("seed.capabilities"),
        tenant_id=tenant,
        capabilities=frozenset({"permissions.view"}),
    )
    async with transaction(engine, ctx, read_only=True) as scoped:
        return frozenset(c.key for c in await permission_queries.capabilities(scoped))


def describe(options: Options, seed: Seeder) -> list[str]:
    moment = f"{options.anchor:%Y-%m-%d %H:%M} UTC"
    lines = [f"company {options.slug} ({options.name}), scale {options.scale}, as of {moment}"]
    lines += [f"  {name}: {count}" for name, count in sorted(seed.counts.items())]
    if not options.with_passwords:
        lines.append(f"  no passwords were set in {options.environment}; accounts stay invited")
        return lines
    lines.append("sign-in accounts (one password for all):")
    lines.append(f"  password: {options.password}")
    lines.append(f"  {options.admin_email}  {options.admin_name}  admin")
    for person in scaled_staff(options.scale):
        if person.key != ADMIN_KEY:
            lines.append(
                f"  {seed_people.address_for(options, person.key)}  {person.name}  {person.role}"
            )
    return lines


async def run(engine: AsyncEngine, options: Options) -> list[str]:
    refuse_unsafe(options.environment, options.allow)
    load("models")
    load("jobs")
    tenant = tenant_id_for(options.slug)
    state = await existing(engine, tenant, options.slug)
    if state == "done":
        return [f"company {options.slug} is already seeded; nothing to do"]
    if state is not None:
        raise Refused(
            f"company {options.slug} exists but was not seeded to the end by this script;"
            " remove it or choose another --company"
        )
    try:
        await provision(
            engine,
            NewCompany(
                options.slug,
                options.name,
                options.admin_email,
                options.admin_name,
                seats=SEATS,
                id=tenant,
            ),
        )
    except IntegrityError as error:
        raise Refused(f"a company with the slug {options.slug} already exists") from error
    capabilities = await all_capabilities(engine, tenant)
    probe = Seeder(engine, tenant, options, capabilities, UUID(int=0))
    admin = await seed_people.adopt_admin(probe, options.admin_email)
    seed = Seeder(engine, tenant, options, capabilities, admin)
    seed.accounts[ADMIN_KEY] = admin
    for _name, step in STEPS:
        await step(seed)
    await seed.call(
        None, None, company_service.change_company, build(CompanyUpdate, home_state=HOME_STATE)
    )
    return describe(options, seed)


def parse(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Seed a demo company through the services.")
    parser.add_argument("--company", default=DEFAULT_SLUG, help="the company slug")
    parser.add_argument("--name", default=DEFAULT_NAME)
    parser.add_argument("--scale", choices=SCALES, default="small")
    parser.add_argument("--domain", default=DEFAULT_DOMAIN, help="email domain for the people")
    parser.add_argument("--admin-email", default=None)
    parser.add_argument("--admin-name", default=DEFAULT_ADMIN)
    parser.add_argument("--password", default=os.environ.get(PHRASE_VARIABLE, DEFAULT_PHRASE))
    parser.add_argument("--orders-per-invoice", type=int, default=None)
    parser.add_argument(
        "--allow", action="store_true", help="seed even though the environment is not safe"
    )
    parser.add_argument("--as-of", default=None, help="an ISO moment to treat as now")
    return parser.parse_args(argv)


def options_from(given: argparse.Namespace, environment: str) -> Options:
    anchor = datetime.fromisoformat(given.as_of) if given.as_of else datetime.now(UTC)
    if anchor.tzinfo is None:
        anchor = anchor.replace(tzinfo=UTC)
    return Options(
        slug=given.company,
        name=given.name,
        scale=given.scale,
        admin_email=(given.admin_email or f"harry.whitfield@{given.domain}").strip().casefold(),
        admin_name=given.admin_name,
        domain=given.domain,
        password=given.password,
        orders_per_invoice=given.orders_per_invoice,
        anchor=anchor,
        environment=environment,
        allow=given.allow,
    )


def main(argv: list[str] | None = None) -> int:
    given = parse(argv)
    configured = settings()
    options = options_from(given, configured.environment)

    async def go() -> list[str]:
        engine = create_engine(configured.database_url.get_secret_value())
        try:
            return await run(engine, options)
        finally:
            await engine.dispose()

    try:
        lines = asyncio.run(go())
    except Refused as refusal:
        print(refusal, file=sys.stderr)
        return 1
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
