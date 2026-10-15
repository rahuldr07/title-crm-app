import hashlib
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import update

from titlecrm.core.dates import local_date, zone
from titlecrm.core.jobs import Work, task
from titlecrm.infrastructure import email
from titlecrm.modules.auth import security_findings
from titlecrm.modules.company import staff_zone
from titlecrm.modules.counties import links_broken_since
from titlecrm.modules.leads import follow_ups_by_owner
from titlecrm.modules.notifications import rules
from titlecrm.modules.notifications.delivery import Notice, notify
from titlecrm.modules.notifications.models import OutgoingEmail
from titlecrm.modules.notifications.rules import Kind
from titlecrm.modules.orders import LateOrder, late_orders
from titlecrm.modules.permissions import accounts_holding

BREACH_LOOKBACK = timedelta(days=2)
WATCH_LOOKBACK = timedelta(hours=2)
SWEEP_LOOKBACK = timedelta(hours=26)


@task("notifications.send_email", attempts=6)
async def send_email(work: Work, email_id: UUID) -> None:
    async with work.read() as ctx:
        row = await ctx.db.get(OutgoingEmail, email_id)
        if row is None or row.sent_at is not None:
            return
        message = email.Message(
            to=row.to_address,
            subject=row.subject,
            text=row.body,
            key=f"notification-email/{row.id}",
        )
    provider = await email.send(message)
    async with work.write() as ctx:
        await ctx.db.execute(
            update(OutgoingEmail)
            .where(OutgoingEmail.id == email_id, OutgoingEmail.sent_at.is_(None))
            .values(sent_at=ctx.now, provider_id=provider)
        )


@task("notifications.announce_broken_links", attempts=3)
async def announce_broken_links(work: Work, since: datetime) -> None:
    async with work.write() as ctx:
        broken = await links_broken_since(ctx, since)
        if not broken:
            return
        recipients = await accounts_holding(ctx, "counties.manage")
        counties = [f"{link.county}, {link.state}" for link in broken]
        await notify(
            ctx,
            recipients,
            Kind.LINK_CHECK_FAILED,
            Notice(
                f"{rules.plural(len(broken), 'county link')} not working",
                f"{rules.names_line(counties)} failed the latest check.",
                "/linkcheck",
                f"broken-links:{since.isoformat()}",
            ),
        )


@task("notifications.announce_breaches", attempts=3)
async def announce_breaches(work: Work) -> None:
    async with work.write() as ctx:
        late = await late_orders(ctx, ctx.now - BREACH_LOOKBACK)
        if not late:
            return
        day = local_date(ctx.now, zone(await staff_zone(ctx)))
        everything = await accounts_holding(ctx, "orders.view.all")
        viewers = await accounts_holding(ctx, "orders.view")
        for audience, mine in _breach_audiences(late, everything, viewers):
            numbers = ", ".join(order.number for order in mine[: rules.SHOWN * 2])
            fingerprint = hashlib.sha256(
                ",".join(str(order.id) for order in mine).encode()
            ).hexdigest()[:12]
            await notify(
                ctx,
                audience,
                Kind.ORDER_BREACHED,
                Notice(
                    f"{rules.plural(len(mine), 'order')} past due",
                    f"The client is already owed an explanation: {numbers}.",
                    "/orders",
                    f"orders-breached:{day.isoformat()}:{fingerprint}",
                ),
            )


def _breach_audiences(
    late: list[LateOrder], everything: set[UUID], viewers: set[UUID]
) -> list[tuple[set[UUID], list[LateOrder]]]:
    groups: list[tuple[set[UUID], list[LateOrder]]] = [(everything, late)]
    for account in sorted(viewers - everything, key=str):
        mine = [order for order in late if account in order.people]
        if mine:
            groups.append(({account}, mine))
    return groups


@task("notifications.announce_follow_ups", attempts=3)
async def announce_follow_ups(work: Work) -> None:
    async with work.write() as ctx:
        counts = await follow_ups_by_owner(ctx)
        if not counts:
            return
        day = local_date(ctx.now, zone(await staff_zone(ctx)))
        managers = await accounts_holding(ctx, "leads.manage")
        for entry in counts:
            who = managers if entry.owner_id is None else {entry.owner_id}
            await notify(
                ctx,
                who,
                Kind.LEAD_FOLLOW_UP,
                Notice(
                    f"{rules.plural(entry.count, 'lead')} to follow up",
                    "Flagged, due for a follow-up, or gone quiet on their own.",
                    "/leads",
                    f"lead-follow-up:{day.isoformat()}:{entry.owner_id or 'unowned'}",
                ),
            )


async def announce_security(work: Work, lookback: timedelta) -> None:
    async with work.write() as ctx:
        found = await security_findings(ctx, ctx.now - lookback)
        if not found:
            return
        recipients = await accounts_holding(ctx, "audit.view")
        for finding in found:
            await notify(
                ctx,
                recipients,
                Kind.SECURITY_ALERT,
                Notice(finding.title, finding.body, "/security", finding.key),
            )


@task("notifications.watch_security", attempts=3)
async def watch_security(work: Work) -> None:
    await announce_security(work, WATCH_LOOKBACK)


@task("notifications.sweep_security", attempts=3)
async def sweep_security(work: Work) -> None:
    await announce_security(work, SWEEP_LOOKBACK)
