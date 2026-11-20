from uuid import UUID, uuid7

from sqlalchemy import select

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.crypto import seal
from titlecrm.core.jobs import defer
from titlecrm.modules.auth.flows import recent
from titlecrm.modules.auth.models import Account, AuthEmail, EmailKind
from titlecrm.modules.auth.rules import may_send

MARKER = "[[token]]"
UNLESS_YOU = "If you did not ask for this, ignore this email.\n"
NOT_YOU = " If this was not you, contact your administrator at once.\n"
TEMPLATES: dict[EmailKind, tuple[str, str, str | None]] = {
    EmailKind.INVITE: (
        "You are invited to Title CRM",
        "Hello {name},\n\nSet your Title CRM password here within 24 hours:\n{link}\n",
        "/invite",
    ),
    EmailKind.RESET: (
        "Reset your Title CRM password",
        "Hello {name},\n\nReset your Title CRM password here within 30 minutes:\n{link}\n\n"
        + UNLESS_YOU,
        "/reset-password",
    ),
    EmailKind.CHANGED: (
        "Your Title CRM password was changed",
        "Hello {name},\n\nYour Title CRM password was changed and your other sessions were"
        " signed out." + NOT_YOU,
        None,
    ),
    EmailKind.EMAIL_CHANGE: (
        "Confirm your new email for Title CRM",
        "Hello {name},\n\nConfirm this address for your Title CRM account within 24 hours:\n"
        "{link}\n\n" + UNLESS_YOU,
        "/confirm-email",
    ),
    EmailKind.EMAIL_CHANGED: (
        "Your Title CRM email was changed",
        "Hello {name},\n\nYour Title CRM account now uses {new}." + NOT_YOU,
        None,
    ),
    EmailKind.RECOVERY: (
        "Recover your Title CRM account",
        "Hello {name},\n\nTo remove the second factors you lost, open this link within 24"
        " hours, enter your password and choose a new one:\n{link}\n\n" + UNLESS_YOU,
        "/recover",
    ),
    EmailKind.SECOND_FACTORS_REMOVED: (
        "Your Title CRM second factors were removed",
        "Hello {name},\n\nYour Title CRM password was changed, every passkey, authenticator"
        " and recovery code on your account was removed and every session signed out; set up a"
        " new second factor when you next sign in." + NOT_YOU,
        None,
    ),
    EmailKind.SECOND_FACTOR_RESET: (
        "Reset your Title CRM second factors",
        "Hello {name},\n\nAn administrator started resetting your Title CRM second factors."
        " Within 24 hours, open this link, enter the code the administrator read to you and"
        " choose a new password:\n{link}\n\nIf you did not ask an administrator for this, do"
        " not use the link and tell another administrator at once.\n",
        "/reset-second-factors",
    ),
    EmailKind.RESET_STARTED: (
        "An administrator started resetting your Title CRM second factors",
        "Hello {name},\n\nAn administrator started resetting the second factors on your Title"
        " CRM account. A second administrator must approve it before you get a link." + NOT_YOU,
        None,
    ),
    EmailKind.FACTORS_CHANGED: (
        "Your Title CRM second factors changed",
        "Hello {name},\n\n{change}" + NOT_YOU,
        None,
    ),
    EmailKind.RECOVERY_REFUSED: (
        "Recovering your Title CRM account",
        "Hello {name},\n\nSomeone asked to recover your Title CRM account by email. Accounts"
        " with administrator permissions cannot be recovered that way: ask another"
        " administrator to reset your second factors.\n\n" + UNLESS_YOU,
        None,
    ),
    EmailKind.SIGN_IN_CODE: (
        "Your Title CRM sign-in code",
        "Hello {name},\n\nYour Title CRM sign-in code is " + MARKER + ". It works once, for 10"
        " minutes, on the browser that asked for it.\n\nIf you are not signing in right now,"
        " someone has your password: change it at once and tell your administrator.\n",
        None,
    ),
    EmailKind.NEW_DEVICE: (
        "New sign-in to Title CRM",
        "Hello {name},\n\nYour Title CRM account was signed in to from {device} ({ip}) at"
        " {at}." + NOT_YOU,
        None,
    ),
    EmailKind.BREACHED: (
        "Change your Title CRM password",
        "Hello {name},\n\nSomeone just tried to sign in to your Title CRM account with your"
        " password, and that password appears in a public data breach. They were not let in."
        " Choose a new password here, and do not reuse it anywhere else:\n{address}"
        "/forgot-password\n\nIf this was you, you still need a new password: this one is no"
        " longer safe.\n",
        None,
    ),
    EmailKind.LOCKED_OUT: (
        "Your Title CRM password was switched off",
        "Hello {name},\n\nToo many wrong passwords were tried on your Title CRM account, so the"
        " password was switched off to protect it. Choose a new password to sign in again, which"
        " also clears the waiting time:\n{address}/forgot-password\n\nIf you were not trying to"
        " sign in, tell your administrator.\n",
        None,
    ),
}


async def queue(
    ctx: RequestContext,
    account: UUID,
    kind: EmailKind,
    to: str,
    token: str | None = None,
    **fill: str,
) -> None:
    subject, body, path = TEMPLATES[kind]
    row = uuid7()
    address = settings().app_base_url
    link = f"{address}{path}#{MARKER}" if path else ""
    sealed = None if token is None else await seal(ctx, token, "auth_emails", "sealed_token", row)
    ctx.db.add(
        AuthEmail(
            id=row,
            tenant_id=ctx.tenant_id,
            account_id=account,
            kind=kind,
            to_address=to,
            subject=subject,
            body=body.format(link=link, address=address, **fill),
            sealed_token=sealed,
        )
    )
    await ctx.db.flush()
    await defer(ctx, "auth.send_email", email_id=row)


async def warn(ctx: RequestContext, account: UUID, kind: EmailKind) -> bool:
    sent = await recent(
        ctx, AuthEmail.created_at, AuthEmail.account_id == account, AuthEmail.kind == kind
    )
    if not may_send(sent, ctx.now):
        return False
    who = (
        await ctx.db.execute(select(Account.email, Account.name).where(Account.id == account))
    ).one()
    await queue(ctx, account, kind, who.email, name=who.name)
    return True


def filled(body: str, token: str | None) -> str:
    return body if token is None else body.replace(MARKER, token)
