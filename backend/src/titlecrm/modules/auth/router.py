import unicodedata
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import APIRouter, Request, Response
from sqlalchemy import text, update

from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Command, Query
from titlecrm.core.errors import Conflict, Unauthorized
from titlecrm.core.middleware import client_key
from titlecrm.modules.auth import challenges
from titlecrm.modules.auth.challenges import EXPIRED, Pending, methods_of
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE, csrf_token
from titlecrm.modules.auth.flows import digest, open_challenge, record, revoke_session
from titlecrm.modules.auth.models import Account
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.auth.rules import CHALLENGE_LIFETIME, ChallengeState, usable
from titlecrm.modules.auth.schemas import (
    AuthenticatorCodeCreate,
    AuthenticatorSetupOut,
    ChallengeOut,
    CsrfOut,
    MeOut,
    NextStepOut,
    PasskeyAssertionCreate,
    PasskeyCreate,
    PasskeyOptionsOut,
    PasswordSignInCreate,
    RecoveryCodeCreate,
    SignedInOut,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
FIND = text("SELECT * FROM find_accounts(:email)")
CHALLENGE = text("SELECT * FROM challenge_by_token(:hash)")
VERIFIES = 3
FAILED = "Those details do not match an account; check them or reset your password."
MISSED = "That did not match; try again, or use another method."
type Check = Callable[[RequestContext, Pending], Awaitable[list[str] | None]]


def company_of(tenant: UUID, account: UUID) -> RequestContext:
    return RequestContext(scope=Scope.TENANT, actor=UserActor(account), tenant_id=tenant)


def cookie(response: Response, name: str, value: str, max_age: int | None = None) -> None:
    response.set_cookie(
        name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="strict"
    )


@router.post("/sign-in/password")
async def sign_in_with_password(
    body: PasswordSignInCreate, request: Request, response: Response
) -> ChallengeOut:
    email = unicodedata.normalize("NFC", body.email).strip().casefold()
    engine = request.app.state.engine
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.sign_in"))
    async with transaction(engine, anonymous) as ctx:
        candidates = (await ctx.db.execute(FIND, {"email": email})).all()
    if body.company is not None:
        candidates = [row for row in candidates if row.company == body.company]
    checked = candidates[:VERIFIES]
    matched = []
    for row in [*checked, *[None] * (VERIFIES - len(checked))]:
        ok, fresh = await verify_password(body.password, row.password_hash if row else None)
        if ok and row is not None:
            matched.append((row, fresh))
    if not matched:
        where = {"client": client_key(request.scope)}
        for row in checked:
            failed = company_of(row.tenant_id, row.account_id)
            async with transaction(engine, failed) as ctx:
                await record(ctx, "sign_in.failed", row.account_id, where)
        if not checked:
            async with transaction(engine, anonymous) as ctx:
                await record(ctx, "sign_in.failed", None, where)
        raise Unauthorized("auth.sign_in_failed", FAILED)
    if len(matched) > 1:
        raise Conflict(
            "auth.choose_company",
            "This email signs in to more than one company; choose one.",
            fields={"company": ", ".join(row.company for row, _ in matched)},
        )
    account, fresh = matched[0]
    async with transaction(engine, company_of(account.tenant_id, account.account_id)) as ctx:
        if fresh is not None:
            await ctx.db.execute(
                update(Account)
                .where(
                    Account.id == account.account_id, Account.password_hash == account.password_hash
                )
                .values(password_hash=fresh)
            )
        challenge = await open_challenge(ctx, account.account_id)
        await record(ctx, "sign_in.password_ok", account.account_id)
        methods = await methods_of(ctx, account.account_id)
    cookie(response, CHALLENGE_COOKIE, challenge, int(CHALLENGE_LIFETIME.total_seconds()))
    return ChallengeOut(next="second_factor" if methods else "enrol_second_factor", methods=methods)


@asynccontextmanager
async def challenged(request: Request) -> AsyncIterator[tuple[RequestContext, Pending]]:
    raw = request.cookies.get(CHALLENGE_COOKIE)
    engine = request.app.state.engine
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.challenge"))
    async with transaction(engine, anonymous) as ctx:
        found = (await ctx.db.execute(CHALLENGE, {"hash": digest(raw or "")})).one_or_none()
        now = ctx.now
    if found is None or not usable(
        ChallengeState(found.expires_at, found.used_at, found.failures), now
    ):
        raise Unauthorized("auth.challenge_expired", EXPIRED)
    pending = Pending(found.challenge_id, found.tenant_id, found.account_id)
    async with transaction(engine, company_of(pending.tenant_id, pending.account_id)) as ctx:
        yield ctx, pending


async def complete(request: Request, response: Response, method: str, check: Check) -> SignedInOut:
    client = client_key(request.scope)
    async with challenged(request) as (ctx, pending):
        codes = await check(ctx, pending)
        token = None
        if codes is None:
            await challenges.fail(ctx, pending, method, client)
        else:
            agent = request.headers.get("user-agent")
            token = await challenges.finish(ctx, pending, method, agent)
    if codes is None or token is None:
        raise Unauthorized("auth.second_factor_failed", MISSED)
    cookie(response, COOKIE, token)
    response.delete_cookie(
        CHALLENGE_COOKIE, path="/", secure=True, httponly=True, samesite="strict"
    )
    return SignedInOut(recovery_codes=codes)


@router.post("/enrol/totp")
async def start_authenticator(request: Request) -> AuthenticatorSetupOut:
    async with challenged(request) as (ctx, pending):
        setup = await challenges.start_totp(ctx, pending)
    return AuthenticatorSetupOut(secret=setup.secret, uri=setup.uri, qr_svg=setup.qr_svg)


@router.post("/enrol/totp/confirm")
async def confirm_authenticator(
    body: AuthenticatorCodeCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request, response, "totp", lambda ctx, found: challenges.confirm_totp(ctx, found, body.code)
    )


@router.post("/enrol/passkey/options")
async def start_passkey(request: Request) -> PasskeyOptionsOut:
    async with challenged(request) as (ctx, pending):
        return PasskeyOptionsOut(options=await challenges.start_passkey(ctx, pending))


@router.post("/enrol/passkey")
async def add_passkey(body: PasskeyCreate, request: Request, response: Response) -> SignedInOut:
    return await complete(
        request,
        response,
        "passkey",
        lambda ctx, found: challenges.add_passkey(ctx, found, body.credential, body.name),
    )


@router.post("/sign-in/totp")
async def sign_in_with_authenticator(
    body: AuthenticatorCodeCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request, response, "totp", lambda ctx, found: challenges.use_totp(ctx, found, body.code)
    )


@router.post("/sign-in/passkey/options")
async def passkey_options(request: Request) -> PasskeyOptionsOut:
    async with challenged(request) as (ctx, pending):
        return PasskeyOptionsOut(options=await challenges.passkey_options(ctx, pending))


@router.post("/sign-in/passkey")
async def sign_in_with_passkey(
    body: PasskeyAssertionCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request,
        response,
        "passkey",
        lambda ctx, found: challenges.use_passkey(ctx, found, body.credential),
    )


@router.post("/sign-in/recovery-code")
async def sign_in_with_recovery_code(
    body: RecoveryCodeCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request,
        response,
        "recovery_code",
        lambda ctx, found: challenges.use_recovery_code(ctx, found, body.code),
    )


@router.post("/sign-out")
async def sign_out(ctx: Command, response: Response) -> NextStepOut:
    if ctx.session_id is not None and ctx.user_id is not None:
        await revoke_session(ctx, ctx.session_id, ctx.user_id)
    response.delete_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="strict")
    return NextStepOut(next="signed_out")


@router.get("/me")
async def me(ctx: Query) -> MeOut:
    if ctx.user_id is None or ctx.tenant_id is None:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    return MeOut(account_id=ctx.user_id, tenant_id=ctx.tenant_id)


@router.get("/csrf")
async def csrf(ctx: Query) -> CsrfOut:
    if ctx.session_id is None:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    return CsrfOut(token=csrf_token(ctx.session_id))
