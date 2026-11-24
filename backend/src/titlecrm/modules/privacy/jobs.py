import logging
from datetime import datetime
from uuid import UUID, uuid7

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import Work, task
from titlecrm.core.security import record
from titlecrm.modules.audit import purge_before
from titlecrm.modules.auth import purge_expired
from titlecrm.modules.chat import erase_person, export_person
from titlecrm.modules.privacy import rules
from titlecrm.modules.privacy.models import (
    Attachment,
    DataRequest,
    RetentionRun,
    RetentionSetting,
)
from titlecrm.modules.privacy.rules import Kind, RequestKind

log = logging.getLogger("titlecrm.privacy")
CHAT_JOB = "privacy.include_chat"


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


@task(CHAT_JOB, attempts=3)
async def include_chat(work: Work, request_id: UUID) -> None:
    async with work.write() as ctx:
        found = await ctx.db.get_one(DataRequest, request_id, with_for_update=True)
        account = found.subject_account_id
        if account is None:
            return
        if found.kind is RequestKind.ACCESS:
            chat = await export_person(ctx, account)
            await ctx.db.execute(
                insert(Attachment)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    request_id=found.id,
                    section="chat",
                    body=chat,
                )
                .on_conflict_do_update(
                    index_elements=["tenant_id", "request_id", "section"], set_={"body": chat}
                )
            )
            added = {"chat_messages": len(chat["messages"])}
        elif found.kind is RequestKind.ERASURE:
            added = {"chat_messages_removed": await erase_person(ctx, account)}
            await ctx.db.execute(
                delete(Attachment).where(
                    Attachment.request_id.in_(
                        select(DataRequest.id).where(DataRequest.subject_account_id == account)
                    )
                )
            )
        else:
            return
        await ctx.set_command(CHAT_JOB)
        found.result = {**(found.result or {}), **added}
