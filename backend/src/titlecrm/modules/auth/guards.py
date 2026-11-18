import time
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from math import ceil
from typing import Any, Literal
from uuid import UUID, uuid7

from limits import parse
from limits.storage import MemoryStorage
from limits.strategies import MovingWindowRateLimiter
from sqlalchemy import ColumnElement, Row, case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.errors import TooMany
from titlecrm.core.security import record
from titlecrm.modules.auth.flows import company_of
from titlecrm.modules.auth.models import KnownDevice, SignInGuard
from titlecrm.modules.auth.rules import (
    DEVICE_FAILURES,
    DEVICE_LIFETIME,
    DISABLE_AT,
    FREE_FAILURES,
    MOST_DEVICES,
    wait_for,
)

CLIENT_FAILURES = "100/hour"
type Counter = Literal["device", "account"]


@dataclass(frozen=True, slots=True)
class Claim:
    counter: Counter | None
    failures: int


async def claim(ctx: RequestContext, account: UUID, device: bytes | None) -> Claim:
    if device is not None:
        known = await ctx.db.scalar(
            update(KnownDevice)
            .where(
                KnownDevice.account_id == account,
                KnownDevice.token_hash == device,
                KnownDevice.failures < DEVICE_FAILURES,
                KnownDevice.last_used_at > ctx.now - DEVICE_LIFETIME,
            )
            .values(failures=KnownDevice.failures + 1)
            .returning(KnownDevice.failures)
        )
        if known is not None:
            return Claim("device", known)
    counted = await _bump(
        ctx,
        account,
        (SignInGuard.failures < DISABLE_AT)
        & (SignInGuard.wait_until.is_(None) | (SignInGuard.wait_until <= ctx.now)),
    )
    if counted is None:
        failures = await ctx.db.scalar(
            select(SignInGuard.failures).where(SignInGuard.account_id == account)
        )
        return Claim(None, failures or 0)
    await _wait(ctx, account, counted)
    return Claim("account", counted)


async def _wait(ctx: RequestContext, account: UUID, failures: int) -> None:
    pause = wait_for(failures)
    await ctx.db.execute(
        update(SignInGuard)
        .where(SignInGuard.account_id == account)
        .values(wait_until=ctx.now + pause if pause else None)
    )


async def _bump(
    ctx: RequestContext, account: UUID, where: ColumnElement[bool] | None = None
) -> int | None:
    return await ctx.db.scalar(
        insert(SignInGuard)
        .values(id=uuid7(), tenant_id=ctx.tenant_id, account_id=account, failures=1)
        .on_conflict_do_update(
            index_elements=[SignInGuard.tenant_id, SignInGuard.account_id],
            set_={"failures": SignInGuard.failures + 1, "updated_at": func.now()},
            where=where,
        )
        .returning(SignInGuard.failures)
    )


async def note_disable(ctx: RequestContext, account: UUID, claimed: Claim) -> None:
    if claimed.counter == "account" and claimed.failures == DISABLE_AT:
        await record(ctx, "password.disabled", account)


async def count_failure(ctx: RequestContext, account: UUID) -> None:
    counted = await _bump(ctx, account) or 0
    await _wait(ctx, account, counted)
    await note_disable(ctx, account, Claim("account", counted))


async def give_back(
    ctx: RequestContext, account: UUID, device: bytes | None, claimed: Claim
) -> None:
    if claimed.counter == "device":
        await ctx.db.execute(
            update(KnownDevice)
            .where(KnownDevice.account_id == account, KnownDevice.token_hash == device)
            .values(failures=func.greatest(KnownDevice.failures - 1, 0))
        )
        return
    await ctx.db.execute(
        update(SignInGuard)
        .where(SignInGuard.account_id == account)
        .values(
            failures=func.greatest(SignInGuard.failures - 1, 0),
            wait_until=case(
                (SignInGuard.failures - 1 < FREE_FAILURES, None), else_=SignInGuard.wait_until
            ),
        )
    )


async def clear(ctx: RequestContext, account: UUID, device: bytes | None = None) -> None:
    await ctx.db.execute(
        update(SignInGuard)
        .where(SignInGuard.account_id == account)
        .values(failures=0, wait_until=None)
    )
    if device is None:
        return
    await ctx.db.execute(
        update(KnownDevice)
        .where(KnownDevice.account_id == account, KnownDevice.token_hash == device)
        .values(failures=0)
    )


async def remember_device(ctx: RequestContext, account: UUID, device: bytes) -> None:
    await ctx.db.execute(
        insert(KnownDevice)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            account_id=account,
            token_hash=device,
            failures=0,
            last_used_at=ctx.now,
        )
        .on_conflict_do_update(
            index_elements=[KnownDevice.tenant_id, KnownDevice.account_id, KnownDevice.token_hash],
            set_={"failures": 0, "last_used_at": ctx.now, "updated_at": func.now()},
        )
    )
    stale = (
        select(KnownDevice.id)
        .where(KnownDevice.account_id == account)
        .order_by(KnownDevice.last_used_at.desc(), KnownDevice.id.desc())
        .offset(MOST_DEVICES)
    )
    await ctx.db.execute(delete(KnownDevice).where(KnownDevice.id.in_(stale)))


async def is_known_device(ctx: RequestContext, account: UUID, device: bytes | None) -> bool:
    if device is None:
        return False
    found = await ctx.db.scalar(
        select(KnownDevice.id).where(
            KnownDevice.account_id == account,
            KnownDevice.token_hash == device,
            KnownDevice.last_used_at > ctx.now - DEVICE_LIFETIME,
        )
    )
    return found is not None


async def claim_each(
    engine: AsyncEngine, found: Sequence[Row[Any]], device: bytes | None
) -> dict[UUID, Claim]:
    claims = {}
    for row in found:
        async with transaction(engine, company_of(row.tenant_id, row.account_id)) as ctx:
            claims[row.account_id] = await claim(ctx, row.account_id, device)
    return claims


async def give_back_except(
    engine: AsyncEngine,
    found: Sequence[Row[Any]],
    claims: dict[UUID, Claim],
    keep: UUID | None,
    device: bytes | None,
) -> None:
    for row in found:
        if row.account_id != keep and claims[row.account_id].counter is not None:
            async with transaction(engine, company_of(row.tenant_id, row.account_id)) as ctx:
                await give_back(ctx, row.account_id, device, claims[row.account_id])


class ClientFailures:
    def __init__(self, limit: str = CLIENT_FAILURES) -> None:
        self.rate = parse(limit)
        self.window = MovingWindowRateLimiter(MemoryStorage())
        self.running: dict[str, int] = {}

    @contextmanager
    def attempt(self, client: str) -> Iterator[None]:
        running = self.running.get(client, 0)
        if not self.window.test(self.rate, client, cost=running + 1):
            reset = self.window.get_window_stats(self.rate, client).reset_time
            raise TooMany(
                "auth.too_many_attempts",
                "Too many failed attempts from your network; try again later.",
                headers={"retry-after": str(max(1, ceil(reset - time.time())))},
            )
        self.running[client] = running + 1
        try:
            yield
        finally:
            self.running[client] -= 1
            if not self.running[client]:
                del self.running[client]

    def failed(self, client: str) -> None:
        self.window.hit(self.rate, client)
