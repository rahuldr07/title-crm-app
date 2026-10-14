import logging
from datetime import datetime
from uuid import uuid7

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import Work, task
from titlecrm.core.security import record
from titlecrm.modules.audit import purge_before
from titlecrm.modules.auth import purge_expired
from titlecrm.modules.privacy import rules
from titlecrm.modules.privacy.models import RetentionRun, RetentionSetting
from titlecrm.modules.privacy.rules import Kind

log = logging.getLogger("titlecrm.privacy")


async def sweep(ctx: RequestContext, kind: Kind, before: datetime) -> int:
    if kind is Kind.AUDIT_LOG:
        return await purge_before(ctx, before, rules.BATCH)
    return await purge_expired(ctx, kind.value, before, rules.BATCH)


@task("privacy.run_retention", attempts=3)
async def run_retention(work: Work) -> None:
    started = work.ctx.now
    async with work.read() as ctx:
        chosen = {row.kind: row.keep_days for row in await ctx.db.scalars(select(RetentionSetting))}
    counts: dict[str, int] = {}
    batches = 0
    truncated = False
    for kind in rules.ENFORCED:
        days = max(rules.keep_days(kind, chosen.get(kind)), rules.POLICIES[kind].minimum_days)
        before = rules.cutoff(work.ctx.now, days)
        removed = 0
        for _ in range(rules.MOST_BATCHES):
            async with work.write() as ctx:
                await ctx.set_command("privacy.retention_sweep")
                gone = await sweep(ctx, kind, before)
            batches += 1
            removed += gone
            if gone < rules.BATCH:
                break
        else:
            truncated = True
        counts[kind.value] = removed
    async with work.write() as ctx:
        await ctx.set_command("privacy.retention_run")
        ctx.db.add(
            RetentionRun(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                started_at=started,
                finished_at=ctx.now,
                counts=counts,
                batches=batches,
                truncated=truncated,
            )
        )
        await record(ctx, "privacy.retention_run", None, {**counts, "batches": batches})
    log.info("retention removed %s", counts)
