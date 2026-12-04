import hashlib
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import update

from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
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
from titlecrm.modules.orders import LateOrder, OrderAlert, alert_facts, late_orders, rush_waiting
from titlecrm.modules.permissions import accounts_holding, accounts_reaching_all, describe_role
from titlecrm.modules.staff import member_of_account, names_of_accounts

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
        managers = await accounts_reaching_all(ctx, "orders.move")
        viewers = await accounts_holding(ctx, "orders.view")
        for audience, mine in _breach_audiences(late, managers, viewers):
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


@task("notifications.order_alert", attempts=3)
async def announce_order_alert(
    work: Work, order_id: UUID, alert: OrderAlert, at: datetime, holder_id: UUID | None = None
) -> None:
    async with work.write() as ctx:
        facts = await alert_facts(ctx, order_id, at)
        if facts is None:
            return
        if alert is OrderAlert.WAITED:
            audience = await accounts_reaching_all(ctx, "orders.move")
        else:
            audience = {holder_id} if holder_id else set()
        audience -= {facts.actor_id}
        if not audience:
            return
        names = await names_of_accounts(ctx, {facts.actor_id} if facts.actor_id else set())
        who = names.get(facts.actor_id, "Someone") if facts.actor_id else "Someone"
        await notify(
            ctx,
            audience,
            Kind.ORDER_BREACHED,
            Notice(
                *rules.order_alert_text(
                    alert.value, facts.number, who, (facts.left, facts.entered), facts.reason
                ),
                f"/orders/{order_id}",
                f"order-{alert.value}:{order_id}:{at.isoformat()}",
            ),
        )


@task("notifications.rush_waiting", attempts=3)
async def announce_rush_waiting(work: Work, order_id: UUID) -> None:
    async with work.write() as ctx:
        found = await rush_waiting(ctx, order_id)
        if found is None:
            return
        number, about, maker = found
        audience = await accounts_reaching_all(ctx, "assign.manage")
        await notify(
            ctx,
            audience - {maker} if maker else audience,
            Kind.ORDER_BREACHED,
            Notice(
                f"Rush order {number} is waiting to be given out",
                about,
                "/team?tab=give",
                f"rush-waiting:{order_id}",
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
        managers = await accounts_reaching_all(ctx, "leads.manage")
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


@task("notifications.role_expired", attempts=3)
async def announce_role_expired(
    work: Work, account_id: UUID, role_id: UUID, ends_at: datetime, given_by: UUID | None = None
) -> None:
    async with work.write() as ctx:
        try:
            role = (await describe_role(ctx, role_id)).name
        except NotFound:
            role = "The second role"
        day = local_date(ends_at, zone(await staff_zone(ctx)))
        ended = f"{day.day} {day:%b %Y}"
        key = f"role-expired:{account_id}:{role_id}:{ends_at.isoformat()}"
        await notify(
            ctx,
            [account_id],
            Kind.SECURITY_ALERT,
            Notice(
                "Your second role has ended",
                f"{role} ended on {ended}, as planned. Your job role is unchanged.",
                None,
                key,
            ),
        )
        if given_by is None or given_by == account_id:
            return
        member = await member_of_account(ctx, account_id)
        who = (await names_of_accounts(ctx, [account_id])).get(account_id, "A colleague")
        await notify(
            ctx,
            [given_by],
            Kind.SECURITY_ALERT,
            Notice(
                f"{who}'s second role has ended",
                f"{role}, which you gave until {ended}, has ended.",
                f"/staff/{member}" if member else None,
                key,
            ),
        )
