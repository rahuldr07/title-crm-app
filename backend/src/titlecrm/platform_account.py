import argparse
import asyncio

from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import create_engine, transaction
from titlecrm.metadata import load
from titlecrm.modules.tenants import create_platform_account


async def invite(engine: AsyncEngine, email: str, name: str) -> str:
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tenants.platform_account"))
    async with transaction(engine, platform) as ctx:
        return await create_platform_account(ctx, email, name)


def main() -> None:
    parser = argparse.ArgumentParser(description="Invite a platform-owner console user.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    given = parser.parse_args()
    load("models")

    async def run() -> str:
        engine = create_engine(settings().database_url.get_secret_value())
        try:
            return await invite(engine, given.email, given.name)
        finally:
            await engine.dispose()

    print(asyncio.run(run()))


if __name__ == "__main__":
    main()
