import argparse
import asyncio
import sys
from pathlib import Path
from uuid import UUID, uuid7

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import create_engine, transaction
from titlecrm.core.jobs import Work
from titlecrm.core.models import InboundEvent
from titlecrm.metadata import load
from titlecrm.modules.intake import jobs, service
from titlecrm.modules.intake.models import IntakeDraft, IntakeMessage
from titlecrm.modules.intake.receiving import Outcome

PROVIDER = "dev"
SAFE_ENVIRONMENTS = frozenset({"development", "test"})
TENANTS = text("SELECT id, slug FROM platform_tenants(NULL)")
MANAGER = frozenset({"intake.view", "intake.manage"})


class Refused(Exception):
    pass


async def company_id(engine: AsyncEngine, slug: str) -> UUID:
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("intake.send"))
    async with transaction(engine, platform, read_only=True) as ctx:
        found = [row.id for row in await ctx.db.execute(TENANTS) if row.slug == slug]
    if not found:
        raise Refused(f"there is no company with the slug {slug}")
    return found[0]


def company(tenant: UUID) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=SystemActor("intake.send"),
        tenant_id=tenant,
        capabilities=MANAGER,
    )


async def summary(engine: AsyncEngine, tenant: UUID, message: UUID) -> list[str]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        held = await ctx.db.get_one(IntakeMessage, message)
        draft = await ctx.db.scalar(
            select(IntakeDraft).where(IntakeDraft.message_id == message, IntakeDraft.position == 0)
        )
    lines = [f"message {held.id}: {held.status.value}"]
    if draft is not None:
        lines.append(f"draft {draft.id}: {draft.status.value}")
        lines += [f"  {name}: {line}" for name, line in sorted(draft.evidence.items())]
    return lines


async def send(
    engine: AsyncEngine, slug: str, raw: bytes, event_id: str | None = None
) -> list[str]:
    environment = settings().environment
    if environment not in SAFE_ENVIRONMENTS:
        raise Refused(f"this helper runs only in development or test, not {environment}")
    load("models")
    load("jobs")
    tenant = await company_id(engine, slug)
    async with transaction(engine, company(tenant)) as ctx:
        address = (await service.address(ctx)).address
    if address is None:
        raise Refused("the company has no intake address")
    named = event_id or f"dev-{uuid7().hex}"
    receipt = await jobs.receive_message(engine, jobs.Envelope(address, raw, PROVIDER, named))
    lines = [f"sent to {address}: {receipt.outcome.value}"]
    if receipt.outcome is Outcome.REJECTED or receipt.message_id is None:
        return lines
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        event = await ctx.db.scalar(
            select(InboundEvent.id).where(
                InboundEvent.provider == PROVIDER,
                InboundEvent.event_id == named,
                InboundEvent.handled_at.is_(None),
            )
        )
    if event is not None:
        await jobs.extract(Work(company(tenant), engine), event)
    if receipt.outcome is Outcome.DUPLICATE and event is None:
        return [*lines, "this event id was already received; nothing was stored"]
    return lines + await summary(engine, tenant, receipt.message_id)


async def run(slug: str, path: Path, event_id: str | None) -> list[str]:
    engine = create_engine(settings().database_url.get_secret_value())
    try:
        return await send(engine, slug, await asyncio.to_thread(path.read_bytes), event_id)
    finally:
        await engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Feed a .eml file through email intake for one company (development only)."
    )
    parser.add_argument("--company", required=True, help="the company's slug")
    parser.add_argument("--event-id", help="reuse an id to try a retried delivery")
    parser.add_argument("file", type=Path, help="a raw RFC 822 message")
    args = parser.parse_args()
    try:
        lines = asyncio.run(run(args.company, args.file, args.event_id))
    except Refused as refusal:
        print(refusal, file=sys.stderr)
        return 1
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
