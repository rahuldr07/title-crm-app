from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import TextClause, select, text, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core import live
from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import Work, task
from titlecrm.modules.auth import account_statuses
from titlecrm.modules.chat.models import (
    Conversation,
    Counter,
    Kind,
    Member,
    MemberRole,
    MemberState,
)
from titlecrm.modules.chat.service import XID, _bump, _current, _join, _leave, _members_changed
from titlecrm.modules.orders import stage_holders

SYNC_ROOMS = "chat.sync_rooms"
LEAVE_COMPANY = "chat.leave_company"
REJOIN_COMPANY = "chat.rejoin_company"
SYNC_ORDER_THREAD = "chat.sync_order_thread"
OPEN_ORDER_THREAD = "chat.open_order_thread"
SYSTEM = text("SELECT set_config('app.chat_system', 'on', true)")
WAS = text("SELECT coalesce(current_setting('app.chat_system', true), '')")
RESTORE = text("SELECT set_config('app.chat_system', :was, true)")
ORDER_LOCK = text(
    "SELECT pg_advisory_xact_lock(hashtext('chat.order_thread:' || :tenant || ':' || :order))"
)
HOLDERS = text("""
SELECT a.id
  FROM accounts a
 WHERE a.status = 'active' AND a.id IN (
   SELECT unnest(CAST(:holders AS uuid[]))
   UNION
   SELECT dm.account_id
     FROM staff_members s
     JOIN staff_departments sd ON sd.tenant_id = s.tenant_id AND sd.staff_member_id = s.id
     JOIN department_members dm
       ON dm.tenant_id = sd.tenant_id AND dm.department_id = sd.department_id
     JOIN role_members rm ON rm.tenant_id = dm.tenant_id AND rm.account_id = dm.account_id
     JOIN roles r ON r.tenant_id = rm.tenant_id AND r.id = rm.role_id
    WHERE s.account_id = ANY(CAST(:holders AS uuid[]))
      AND r.key = 'lead' AND (rm.ends_at IS NULL OR rm.ends_at > now())
 )
""")
SERIAL = text("SELECT pg_advisory_xact_lock(hashtext('chat.sync_rooms:' || :tenant))")
MISSING = """
INSERT INTO chat_conversations (id, tenant_id, kind, title)
  SELECT gen_random_uuid(), t.id, 'announce', 'Announcements' FROM tenants t
ON CONFLICT DO NOTHING;
INSERT INTO chat_conversations (id, tenant_id, kind, title, department_id)
  SELECT gen_random_uuid(), d.tenant_id, 'room', d.name, d.id
    FROM departments d WHERE d.retired_at IS NULL
ON CONFLICT DO NOTHING;
INSERT INTO chat_counters (id, tenant_id, conversation_id)
  SELECT gen_random_uuid(), c.tenant_id, c.id FROM chat_conversations c
   WHERE c.kind IN ('room', 'announce')
     AND NOT EXISTS (SELECT 1 FROM chat_counters k WHERE k.conversation_id = c.id)
"""
RENAME = text("""
UPDATE chat_conversations c SET title = d.name, retired_at = d.retired_at
  FROM departments d
 WHERE d.tenant_id = c.tenant_id AND d.id = c.department_id
   AND c.kind = 'room' AND (:everything OR c.department_id = ANY(:departments))
   AND (c.title IS DISTINCT FROM d.name OR c.retired_at IS DISTINCT FROM d.retired_at)
RETURNING c.id
""")
WANTED = text("""
SELECT c.id, p.account_id
  FROM chat_conversations c
  CROSS JOIN LATERAL (
    SELECT s.account_id
      FROM staff_departments sd
      JOIN staff_members s ON s.tenant_id = sd.tenant_id AND s.id = sd.staff_member_id
      JOIN departments d ON d.tenant_id = sd.tenant_id AND d.id = sd.department_id
     WHERE sd.tenant_id = c.tenant_id AND d.retired_at IS NULL
       AND s.account_id IS NOT NULL AND s.employment_status <> 'left'
       AND (d.id = c.department_id OR d.qc_of_department_id = c.department_id)
    UNION
    SELECT dm.account_id
      FROM department_members dm
      JOIN role_members rm ON rm.tenant_id = dm.tenant_id AND rm.account_id = dm.account_id
      JOIN roles r ON r.tenant_id = rm.tenant_id AND r.id = rm.role_id
     WHERE dm.tenant_id = c.tenant_id AND dm.department_id = c.department_id
       AND r.key = 'lead' AND (rm.ends_at IS NULL OR rm.ends_at > now())
  ) p
  JOIN accounts a ON a.tenant_id = c.tenant_id AND a.id = p.account_id AND a.status = 'active'
 WHERE c.retired_at IS NULL
   AND c.kind = 'room' AND (:everything OR c.department_id = ANY(:departments))
""")
CURRENT = text("""
SELECT c.id, m.account_id
  FROM chat_members m
  JOIN chat_conversations c ON c.tenant_id = m.tenant_id AND c.id = m.conversation_id
 WHERE m.left_at IS NULL AND c.retired_at IS NULL
   AND c.kind = 'room' AND (:everything OR c.department_id = ANY(:departments))
""")
PAIRED = text("SELECT qc_of_department_id FROM departments WHERE id = :department")
EVERYONE = text("""
INSERT INTO chat_member_state (id, tenant_id, conversation_id, account_id)
  SELECT gen_random_uuid(), c.tenant_id, c.id, a.id
    FROM chat_conversations c
    JOIN accounts a ON a.tenant_id = c.tenant_id AND a.status = 'active'
   WHERE c.kind = 'announce'
ON CONFLICT DO NOTHING
RETURNING conversation_id, account_id
""")
PAIRS = text("""
SELECT c.id
  FROM chat_conversations c
  JOIN chat_members m ON m.tenant_id = c.tenant_id AND m.conversation_id = c.id
  JOIN accounts a ON a.tenant_id = c.tenant_id AND a.status = 'active'
   AND a.id = CASE WHEN c.direct_a = :account THEN c.direct_b ELSE c.direct_a END
 WHERE c.kind = 'direct' AND :account IN (c.direct_a, c.direct_b)
   AND m.account_id = :account AND m.left_at IS NOT NULL
""")


async def system(ctx: RequestContext, command: str) -> None:
    await ctx.db.execute(SYSTEM)
    await ctx.set_command(command)


@asynccontextmanager
async def _system_only(ctx: RequestContext) -> AsyncIterator[None]:
    await ctx.db.flush()
    was = await ctx.db.scalar(WAS)
    async with ctx.db.begin_nested():
        await ctx.db.execute(SYSTEM)
        yield
        await ctx.db.flush()
        await ctx.db.execute(RESTORE, {"was": was})


def _order_thread(order_id: UUID) -> Any:
    return select(Conversation.id).where(
        Conversation.kind == Kind.ORDER, Conversation.order_id == order_id
    )


async def order_thread(
    ctx: RequestContext, order_id: UUID, title: str | None = None
) -> UUID | None:
    async with _system_only(ctx):
        await ctx.db.execute(ORDER_LOCK, {"tenant": str(ctx.tenant_id), "order": str(order_id)})
        if title is not None:
            await ctx.set_command(OPEN_ORDER_THREAD)
            await ctx.db.execute(
                insert(Conversation)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    kind=Kind.ORDER,
                    order_id=order_id,
                    title=title,
                    created_by=ctx.user_id,
                )
                .on_conflict_do_nothing()
            )
        found = await ctx.db.scalar(_order_thread(order_id))
        if found is None:
            return None
        await ctx.db.execute(
            insert(Counter)
            .values(id=uuid7(), tenant_id=ctx.tenant_id, conversation_id=found)
            .on_conflict_do_nothing()
        )
        holders = await stage_holders(ctx, order_id)
        wanted = set(await ctx.db.scalars(HOLDERS, {"holders": holders}))
        if title is not None and ctx.user_id is not None:
            wanted.add(ctx.user_id)
        joined = sorted(wanted - await _current(ctx, found), key=str)
        if joined:
            await _join(ctx, found, joined, MemberRole.MEMBER)
            await _bump(ctx, found)
            await _members_changed(ctx, found, joined)
        await live.publish(ctx, "chat", {"kind": "conversation", "conversation": str(found)})
    return found


async def open_order_thread(ctx: RequestContext, order_id: UUID, title: str) -> UUID:
    made = await order_thread(ctx, order_id, title)
    if made is None:
        raise RuntimeError("an order thread was not made")
    return made


async def order_thread_size(ctx: RequestContext, order_id: UUID) -> tuple[UUID, int] | None:
    async with _system_only(ctx):
        found = (
            await ctx.db.execute(
                select(Counter.conversation_id, Counter.last_seq).where(
                    Counter.conversation_id.in_(_order_thread(order_id))
                )
            )
        ).first()
    return (found[0], found[1]) if found else None


async def _scope(ctx: RequestContext, department: UUID | None) -> dict[str, Any]:
    if department is None:
        return {"everything": True, "departments": []}
    paired = await ctx.db.scalar(PAIRED, {"department": department})
    return {"everything": False, "departments": [department, *([paired] if paired else [])]}


async def _pairs(
    ctx: RequestContext, query: TextClause, scope: dict[str, Any]
) -> dict[UUID, set[UUID]]:
    found: dict[UUID, set[UUID]] = {}
    for conversation, account in await ctx.db.execute(query, scope):
        found.setdefault(conversation, set()).add(account)
    return found


@task(SYNC_ROOMS, attempts=3)
async def sync_rooms(work: Work, department_id: UUID | None = None) -> None:
    async with work.write() as ctx:
        await system(ctx, SYNC_ROOMS)
        await ctx.db.execute(SERIAL, {"tenant": str(ctx.tenant_id)})
        for statement in MISSING.split(";"):
            await ctx.db.execute(text(statement))
        scope = await _scope(ctx, department_id)
        for room in (await ctx.db.scalars(RENAME, scope)).all():
            await _bump(ctx, room)
            await live.publish(ctx, "chat", {"kind": "conversation", "conversation": str(room)})
        wanted = await _pairs(ctx, WANTED, scope)
        current = await _pairs(ctx, CURRENT, scope)
        for room in wanted.keys() | current.keys():
            joined = sorted(wanted.get(room, set()) - current.get(room, set()), key=str)
            if joined:
                await _join(ctx, room, joined, MemberRole.MEMBER)
                await _bump(ctx, room)
                await _members_changed(ctx, room, joined)
            gone = current.get(room, set()) - wanted.get(room, set())
            if gone:
                conversation = await ctx.db.get_one(Conversation, room)
                for account in gone:
                    await _leave(ctx, conversation, account)
        for conversation, account in (await ctx.db.execute(EVERYONE)).all():
            await _members_changed(ctx, conversation, [account])


@task(LEAVE_COMPANY, attempts=3)
async def leave_company(work: Work, account_id: UUID) -> None:
    async with work.write() as ctx:
        if (await account_statuses(ctx, [account_id])).get(account_id) != "disabled":
            return
        await system(ctx, LEAVE_COMPANY)
        held = await ctx.db.scalars(
            select(Conversation)
            .join(Member, Member.conversation_id == Conversation.id)
            .where(Member.account_id == account_id, Member.left_at.is_(None))
        )
        for conversation in held.all():
            await _leave(ctx, conversation, account_id)
        announce = await ctx.db.scalar(
            select(Conversation.id).where(Conversation.kind == Kind.ANNOUNCE)
        )
        if announce is not None:
            await ctx.db.execute(
                update(MemberState)
                .where(
                    MemberState.conversation_id == announce, MemberState.account_id == account_id
                )
                .values(changed_xid=XID)
            )
            await _members_changed(ctx, announce, [account_id])
        await live.publish(ctx, "chat_access", {"account": str(account_id)})


@task(REJOIN_COMPANY, attempts=3)
async def rejoin_company(work: Work, account_id: UUID) -> None:
    async with work.write() as ctx:
        if (await account_statuses(ctx, [account_id])).get(account_id) in (None, "disabled"):
            return
        await system(ctx, REJOIN_COMPANY)
        for conversation in (await ctx.db.scalars(PAIRS, {"account": account_id})).all():
            await _join(ctx, conversation, [account_id], MemberRole.MEMBER)
            await _bump(ctx, conversation)
            await _members_changed(ctx, conversation, [account_id])


@task(SYNC_ORDER_THREAD, attempts=3)
async def sync_order_thread(work: Work, order_id: UUID) -> None:
    async with work.write() as ctx:
        await ctx.set_command(SYNC_ORDER_THREAD)
        await order_thread(ctx, order_id)
