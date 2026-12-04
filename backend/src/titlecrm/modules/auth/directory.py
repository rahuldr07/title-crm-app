from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.modules.auth.models import Account, AccountStatus


async def active_account_ids(ctx: RequestContext, ids: Iterable[UUID]) -> set[UUID]:
    rows = await ctx.db.scalars(
        select(Account.id).where(
            Account.id.in_(list(ids)), Account.status != AccountStatus.DISABLED
        )
    )
    return set(rows)


async def active_accounts_by_email(ctx: RequestContext, emails: Iterable[str]) -> dict[str, UUID]:
    wanted = {email.lower() for email in emails}
    rows = await ctx.db.execute(
        select(func.lower(Account.email), Account.id).where(
            func.lower(Account.email).in_(wanted), Account.status != AccountStatus.DISABLED
        )
    )
    return dict(rows.tuples().all())


async def active_account_emails(ctx: RequestContext, ids: Iterable[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(
        select(Account.id, Account.email).where(
            Account.id.in_(list(ids)), Account.status == AccountStatus.ACTIVE
        )
    )
    return dict(rows.tuples().all())


async def account_names(ctx: RequestContext, ids: Iterable[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(select(Account.id, Account.name).where(Account.id.in_(list(ids))))
    return dict(rows.tuples().all())


async def company_emails(ctx: RequestContext) -> set[str]:
    return set(await ctx.db.scalars(select(func.lower(Account.email))))
