from datetime import datetime, timedelta
from uuid import uuid7

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.modules.auth.models import RateHit, SpentProof

HIT_LIFETIME = timedelta(hours=2)
RESERVATION_LIFETIME = timedelta(minutes=5)


def shared() -> RequestContext:
    return RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.limits"))


async def counted(ctx: RequestContext, key: str, window: timedelta) -> tuple[int, datetime | None]:
    row = (
        await ctx.db.execute(
            select(func.count(), func.min(RateHit.created_at)).where(
                RateHit.key == key, RateHit.created_at > ctx.now - window
            )
        )
    ).one()
    return row[0], row[1]


async def add(ctx: RequestContext, *keys: str) -> list[RateHit]:
    rows = [RateHit(id=uuid7(), key=key, created_at=ctx.now) for key in keys]
    ctx.db.add_all(rows)
    await ctx.db.flush()
    return rows


async def count_hits(engine: AsyncEngine, key: str, window: timedelta) -> int:
    async with transaction(engine, shared(), read_only=True) as ctx:
        return (await counted(ctx, key, window))[0]


async def record_hits(engine: AsyncEngine, *keys: str) -> None:
    async with transaction(engine, shared()) as ctx:
        await add(ctx, *keys)


async def allow_hit(engine: AsyncEngine, key: str, limit: int, window: timedelta) -> bool:
    async with transaction(engine, shared()) as ctx:
        await ctx.db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(key, 0))))
        (made,) = await add(ctx, key)
        found, _ = await counted(ctx, key, window)
        if found > limit:
            await ctx.db.execute(delete(RateHit).where(RateHit.id == made.id))
            return False
    return True


async def spend_proof(engine: AsyncEngine, nonce: str, expires_at: datetime) -> bool:
    async with transaction(engine, shared()) as ctx:
        spent = await ctx.db.scalar(
            insert(SpentProof)
            .values(id=uuid7(), nonce=nonce, expires_at=expires_at)
            .on_conflict_do_nothing(index_elements=[SpentProof.nonce])
            .returning(SpentProof.id)
        )
    return spent is not None


async def purge(engine: AsyncEngine) -> None:
    async with transaction(engine, shared()) as ctx:
        await ctx.db.execute(delete(RateHit).where(RateHit.created_at < ctx.now - HIT_LIFETIME))
        await ctx.db.execute(delete(SpentProof).where(SpentProof.expires_at < ctx.now))
