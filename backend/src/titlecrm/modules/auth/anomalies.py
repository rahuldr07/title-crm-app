from collections import defaultdict
from datetime import datetime
from uuid import UUID

from sqlalchemy import text

from titlecrm.core.context import RequestContext
from titlecrm.modules.auth import rules
from titlecrm.modules.auth.rules import Finding, Mark

CANDIDATES = text(
    """
SELECT e.account_id, a.name, e.created_at, coalesce(host(e.ip_address), e.detail ->> 'client')
         AS address
  FROM security_events e
  LEFT JOIN accounts a ON a.tenant_id = e.tenant_id AND a.id = e.account_id
 WHERE e.kind = :kind AND e.created_at >= :since AND e.account_id IN (
   SELECT account_id FROM security_events
    WHERE kind = :kind AND created_at >= :since AND account_id IS NOT NULL
    GROUP BY account_id HAVING count(*) >= :most)
 ORDER BY e.account_id, e.created_at
"""
)
REVOKED = text(
    """
SELECT created_at, coalesce((detail ->> 'count')::int, (detail ->> 'sessions')::int, 0) AS revoked
  FROM security_events
 WHERE kind IN ('sessions.revoked_all', 'sessions.revoked_others', 'sessions.revoked_by_admin')
   AND created_at >= :since
 ORDER BY created_at
"""
)
NETWORKS = text(
    """
SELECT e.account_id, a.name,
       host(network(set_masklen(e.ip_address, CASE family(e.ip_address) WHEN 4 THEN 24 ELSE 48
         END))) || '/' || CASE family(e.ip_address) WHEN 4 THEN '24' ELSE '48' END AS block,
       bool_or(e.created_at >= :since) AS recent, bool_or(e.created_at < :since) AS earlier
  FROM security_events e
  JOIN accounts a ON a.tenant_id = e.tenant_id AND a.id = e.account_id
 WHERE e.kind = 'session.issued' AND e.ip_address IS NOT NULL
   AND e.created_at >= :history AND e.account_id IN (
     SELECT account_id FROM security_events
      WHERE kind = 'session.issued' AND created_at >= :since AND ip_address IS NOT NULL)
 GROUP BY e.account_id, a.name, 3
"""
)
SUPPORT = text(
    """
SELECT e.id, e.detail, a.name
  FROM security_events e
  LEFT JOIN accounts a ON a.tenant_id = e.tenant_id AND a.id = e.account_id
 WHERE e.kind = 'impersonation.started' AND e.created_at >= :since
 ORDER BY e.created_at
"""
)


DISABLED = text(
    """
SELECT e.id, e.account_id, e.created_at, a.name
  FROM security_events e
  LEFT JOIN accounts a ON a.tenant_id = e.tenant_id AND a.id = e.account_id
 WHERE e.kind = 'password.disabled' AND e.created_at >= :since
 ORDER BY e.created_at
"""
)


async def marks_by_account(
    ctx: RequestContext, kind: str, since: datetime, most: int
) -> dict[UUID, tuple[str, list[Mark]]]:
    rows = await ctx.db.execute(CANDIDATES, {"kind": kind, "since": since, "most": most})
    found: dict[UUID, tuple[str, list[Mark]]] = defaultdict(lambda: ("", []))
    for row in rows:
        name, marks = found[row.account_id]
        marks.append(Mark(row.created_at, row.address))
        found[row.account_id] = (row.name or name, marks)
    return dict(found)


async def failed_sign_ins(ctx: RequestContext, since: datetime, day: str) -> list[Finding]:
    found = await marks_by_account(ctx, "sign_in.failed", since, rules.FAILED_SIGN_INS)
    return [
        made
        for account, (name, marks) in found.items()
        if (made := rules.failed_sign_ins(name or "an account", str(account), marks, day))
    ]


async def refusals(ctx: RequestContext, since: datetime, day: str) -> list[Finding]:
    found = await marks_by_account(ctx, "permission.refused", since, rules.REFUSALS)
    return [
        made
        for account, (name, marks) in found.items()
        if (made := rules.refusals(name or "an account", str(account), marks, day))
    ]


async def revocations(ctx: RequestContext, since: datetime, day: str) -> list[Finding]:
    rows = await ctx.db.execute(REVOKED, {"since": since})
    made = rules.revocations([Mark(row.created_at, None, row.revoked) for row in rows], day)
    return [] if made is None else [made]


async def new_networks(ctx: RequestContext, since: datetime) -> list[Finding]:
    rows = await ctx.db.execute(
        NETWORKS, {"since": since, "history": since - rules.NETWORK_HISTORY}
    )
    seen: dict[UUID, tuple[str, set[str], set[str]]] = {}
    for row in rows:
        _, recent, earlier = seen.setdefault(row.account_id, (row.name, set(), set()))
        if row.recent:
            recent.add(row.block)
        if row.earlier:
            earlier.add(row.block)
    return [
        made
        for account, (name, recent, earlier) in seen.items()
        if (
            made := rules.new_network(
                name, str(account), rules.new_networks(frozenset(recent), frozenset(earlier))
            )
        )
    ]


async def support_sessions(ctx: RequestContext, since: datetime) -> list[Finding]:
    rows = await ctx.db.execute(SUPPORT, {"since": since})
    return [
        rules.support_session(
            row.detail.get("by_name", "Someone"),
            row.name or "an account",
            row.detail.get("reason", ""),
            str(row.id),
        )
        for row in rows
    ]


async def disabled_passwords(ctx: RequestContext, since: datetime) -> list[Finding]:
    rows = await ctx.db.execute(DISABLED, {"since": since})
    return [
        rules.password_disabled_alert(row.name or "an account", str(row.id), row.created_at)
        for row in rows
    ]


async def security_findings(ctx: RequestContext, since: datetime) -> list[Finding]:
    day = ctx.now.date().isoformat()
    return [
        *await failed_sign_ins(ctx, since, day),
        *await refusals(ctx, since, day),
        *await revocations(ctx, since, day),
        *await new_networks(ctx, since),
        *await support_sessions(ctx, since),
        *await disabled_passwords(ctx, since),
    ]
