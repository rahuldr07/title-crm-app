from collections.abc import Collection
from dataclasses import dataclass
from uuid import UUID, uuid7

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import defer
from titlecrm.modules.auth import active_account_emails
from titlecrm.modules.notifications import rules
from titlecrm.modules.notifications.models import (
    Notification,
    NotificationPreference,
    OutgoingEmail,
)
from titlecrm.modules.notifications.rules import Channels, Kind

SEND_EMAIL = "notifications.send_email"


async def saved_channels(
    ctx: RequestContext, accounts: Collection[UUID], kind: Kind | None = None
) -> dict[tuple[UUID, Kind], Channels]:
    query = select(NotificationPreference).where(NotificationPreference.account_id.in_(accounts))
    if kind is not None:
        query = query.where(NotificationPreference.kind == kind)
    return {
        (row.account_id, row.kind): Channels(row.in_app, row.email)
        for row in await ctx.db.scalars(query)
    }


@dataclass(frozen=True, slots=True)
class Notice:
    title: str
    body: str
    link: str | None = None
    dedupe: str | None = None


async def notify(
    ctx: RequestContext, recipients: Collection[UUID], kind: Kind, notice: Notice
) -> int:
    reachable = await active_account_emails(ctx, recipients)
    if not reachable:
        return 0
    saved = await saved_channels(ctx, reachable, kind)
    wanted = {account: rules.channels(kind, saved.get((account, kind))) for account in reachable}
    in_app = [account for account in sorted(reachable) if wanted[account].in_app]
    by_email = [account for account in sorted(reachable) if wanted[account].email]
    shown: set[UUID] = set()
    if in_app:
        shown.update(
            await ctx.db.scalars(
                insert(Notification)
                .values(
                    [
                        {
                            "id": uuid7(),
                            "tenant_id": ctx.tenant_id,
                            "account_id": account,
                            "kind": kind,
                            "title": notice.title,
                            "body": notice.body,
                            "link": notice.link,
                            "dedupe_key": notice.dedupe,
                        }
                        for account in in_app
                    ]
                )
                .on_conflict_do_nothing(index_elements=["tenant_id", "account_id", "dedupe_key"])
                .returning(Notification.account_id)
            )
        )
    if by_email:
        body = rules.email_text(notice.body, settings().app_base_url, notice.link)
        queued = await ctx.db.execute(
            insert(OutgoingEmail)
            .values(
                [
                    {
                        "id": uuid7(),
                        "tenant_id": ctx.tenant_id,
                        "account_id": account,
                        "kind": kind,
                        "to_address": reachable[account],
                        "subject": notice.title,
                        "body": body,
                        "dedupe_key": notice.dedupe,
                    }
                    for account in by_email
                ]
            )
            .on_conflict_do_nothing(index_elements=["tenant_id", "account_id", "dedupe_key"])
            .returning(OutgoingEmail.id, OutgoingEmail.account_id)
        )
        for email_id, account in queued.tuples().all():
            await defer(ctx, SEND_EMAIL, email_id=email_id)
            shown.add(account)
    return len(shown)
