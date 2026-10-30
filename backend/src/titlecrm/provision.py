import argparse
import asyncio
import re
from dataclasses import dataclass
from uuid import UUID, uuid7

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import create_engine, transaction
from titlecrm.metadata import load
from titlecrm.modules.auth import send_first_invite
from titlecrm.modules.tenants.rules import normal_email

PROVISION = text("provision_tenant(:id, :slug, :name, :plan, :seats, :admin_email, :admin_name)")
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,40}$")


@dataclass(frozen=True, slots=True)
class NewCompany:
    slug: str
    name: str
    admin_email: str
    admin_name: str
    plan: str = "standard"
    seats: int = 50
    id: UUID | None = None


async def provision(engine: AsyncEngine, company: NewCompany) -> UUID:
    if not SLUG.fullmatch(company.slug):
        raise ValueError("slug is 2 to 41 lowercase letters, digits or dashes")
    if company.seats < 1:
        raise ValueError("seats is at least 1")
    tenant = company.id or uuid7()
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tenants.provision"))
    async with transaction(engine, platform) as ctx:
        await ctx.set_command("tenants.provision")
        await ctx.db.execute(
            select(PROVISION),
            {
                "id": tenant,
                "slug": company.slug,
                "name": company.name,
                "plan": company.plan,
                "seats": company.seats,
                "admin_email": normal_email(company.admin_email),
                "admin_name": company.admin_name,
            },
        )
    scoped = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("tenants.provision"), tenant_id=tenant
    )
    async with transaction(engine, scoped) as ctx:
        await send_first_invite(ctx)
    return tenant


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a company and invite its first admin.")
    parser.add_argument("--slug", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--admin-email", required=True)
    parser.add_argument("--admin-name", required=True)
    parser.add_argument("--plan", default="standard")
    parser.add_argument("--seats", type=int, default=50)
    given = parser.parse_args()
    load("models")
    load("jobs")

    async def run() -> UUID:
        engine = create_engine(settings().database_url.get_secret_value())
        try:
            return await provision(
                engine,
                NewCompany(
                    given.slug,
                    given.name,
                    given.admin_email,
                    given.admin_name,
                    given.plan,
                    given.seats,
                ),
            )
        finally:
            await engine.dispose()

    print(asyncio.run(run()))


if __name__ == "__main__":
    main()
