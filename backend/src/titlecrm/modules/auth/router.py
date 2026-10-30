from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Request, Response
from fastapi import Query as QueryParam
from sqlalchemy import select, text

from titlecrm.core.context import STEP_UP, RequestContext, Scope, SystemActor, blocked
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Command, Identity, Query, Resolve, Resolver
from titlecrm.core.devices import device_label
from titlecrm.core.errors import Forbidden, Invalid, TooMany, Unauthorized
from titlecrm.core.middleware import client_address, client_key
from titlecrm.core.security import record
from titlecrm.modules.auth import (
    challenges,
    emails,
    guards,
    history,
    links,
    queries,
    second_factors,
    service,
    sign_in,
    support,
)
from titlecrm.modules.auth.challenges import EXPIRED, Check, Pending, methods_of
from titlecrm.modules.auth.dependencies import (
    CHALLENGE_COOKIE,
    COOKIE,
    DEVICE_COOKIE,
    Who,
    caller,
    client_failures,
    csrf_token,
    device_hash,
    proof_gate,
)
from titlecrm.modules.auth.flows import (
    SIGNED_OUT,
    Reauth,
    claim_reauth,
    company_of,
    digest,
    lock_account,
    locked_session,
    new_token,
    own_sessions,
    revoke_all_sessions,
    revoke_other_sessions,
    revoke_own_session,
    revoke_session,
    rotate_session,
    second_factor_required,
    signed_in_account,
    stored_password,
)
from titlecrm.modules.auth.flows import Browser as SessionBrowser
from titlecrm.modules.auth.models import Account, AccountSession, EmailKind, LoginChallenge
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.auth.proofs import Purpose
from titlecrm.modules.auth.rules import (
    ABSOLUTE,
    CHALLENGE_LIFETIME,
    DEVICE_LIFETIME,
    EMAIL_CODE_METHOD,
    FACTOR_FAILURES,
    IDLE,
    RESEND_GAP,
    ChallengeKind,
    ChallengeState,
    LinkPurpose,
    RevokedBecause,
    usable,
)
from titlecrm.modules.auth.schemas import (
    AuthenticatorCodeCreate,
    AuthenticatorSetupOut,
    ChallengeOut,
    CsrfOut,
    EmailChangeCreate,
    EmailCodeCreate,
    HistoryFilter,
    ImpersonationBannerOut,
    ImpersonationCreate,
    ImpersonationOut,
    InviteCreate,
    InvitedOut,
    LinkCreate,
    LinkOut,
    LinkPasswordCreate,
    LinkRequestCreate,
    MeOut,
    NextStepOut,
    PasskeyAssertionCreate,
    PasskeyCreate,
    PasskeyOptionsOut,
    PasskeyUpdate,
    PasswordChangeCreate,
    PasswordResetCreate,
    PasswordSignInCreate,
    ProofChallengeOut,
    RecoveryCodeCreate,
    RecoveryCodesOut,
    RecoveryCompleteCreate,
    RevokedCountOut,
    SecondFactorResetCompleteCreate,
    SecondFactorResetCreate,
    SecondFactorResetOut,
    SecondFactorsOut,
    SecurityEventFilter,
    SecurityEventPage,
    SessionOut,
    SessionsRevokedOut,
    SignedInOut,
    SignInPolicyOut,
    SignInPolicyUpdate,
    StepUpOut,
    SupportAccessCreate,
    SupportAccessOut,
    UnlockCreate,
)
from titlecrm.modules.auth.sign_in import Browser

router = APIRouter(prefix="/api/auth", tags=["auth"])
STAFF_ZONE = ZoneInfo("Asia/Kolkata")
CHALLENGE = text("SELECT * FROM challenge_by_token(:hash)")
COMPANY = text("SELECT slug, name FROM tenants WHERE id = :tenant")
END_SUPPORT = text("SELECT end_impersonation(:session)")
MISSED = "That did not match; try again, or use another method."
FIELD = {"password": "password", "totp": "code", "passkey": "credential", "recovery_code": "code"}
FACTOR_STEP_UP = "Confirm it is you with your passkey, authenticator code or a recovery code."
PROOF_PURPOSE = {LinkPurpose.RESET: Purpose.RESET, LinkPurpose.RECOVERY: Purpose.RECOVERY}
type Knows = Callable[[RequestContext, Reauth], Awaitable[bool]]


def cookie(response: Response, name: str, value: str, max_age: int | None = None) -> None:
    response.set_cookie(
        name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="strict"
    )


def session_cookie(response: Response, token: str, remember: bool) -> None:
    cookie(response, COOKIE, token, int(ABSOLUTE.total_seconds()) if remember else None)


def forget(response: Response, name: str) -> None:
    response.delete_cookie(name, path="/", secure=True, httponly=True, samesite="strict")


@router.post("/sign-in/password")
async def sign_in_with_password(
    body: PasswordSignInCreate, request: Request, response: Response
) -> ChallengeOut:
    browser = Browser(
        device_hash(request),
        request.cookies.get(DEVICE_COOKIE) or new_token()[0],
        request.headers.get("user-agent"),
        client_address(request.scope),
        body.remember,
    )
    opened = await sign_in.with_password(
        request.app.state.engine,
        body,
        caller(request),
        browser,
    )
    if opened.session is not None:
        session_cookie(response, opened.session, body.remember)
        cookie(response, DEVICE_COOKIE, browser.raw_device, int(DEVICE_LIFETIME.total_seconds()))
        forget(response, CHALLENGE_COOKIE)
        return ChallengeOut(next="signed_in", methods=[])
    cookie(response, CHALLENGE_COOKIE, opened.challenge, int(CHALLENGE_LIFETIME.total_seconds()))
    if opened.methods == [EMAIL_CODE_METHOD]:
        return ChallengeOut(next="email_code", methods=opened.methods)
    return ChallengeOut(
        next="second_factor" if opened.methods else "enrol_second_factor",
        methods=opened.methods,
    )


@asynccontextmanager
async def challenged(
    request: Request, *kinds: ChallengeKind
) -> AsyncIterator[tuple[RequestContext, Pending]]:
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
    pending = Pending(found.challenge_id, found.tenant_id, found.account_id, kinds=kinds)
    async with transaction(engine, company_of(pending.tenant_id, pending.account_id)) as ctx:
        await ctx.db.execute(
            select(Account.id).where(Account.id == pending.account_id).with_for_update()
        )
        await challenges.require_stage(ctx, pending, pending.kinds)
        yield ctx, pending


async def complete(
    request: Request,
    response: Response,
    method: str,
    check: Check,
    kinds: tuple[ChallengeKind, ...],
) -> SignedInOut:
    client, limiter = client_key(request.scope), client_failures(request)
    device = request.cookies.get(DEVICE_COOKIE) or new_token()[0]
    seen = SessionBrowser(request.headers.get("user-agent"), client_address(request.scope))
    remember = False
    with limiter.attempt(client):
        async with challenged(request, *kinds) as (ctx, pending):
            codes = await check(ctx, pending)
            token = None
            if codes is None:
                await challenges.fail(ctx, pending, method, client)
            else:
                remember = bool(
                    await ctx.db.scalar(
                        select(LoginChallenge.remember).where(
                            LoginChallenge.id == pending.challenge_id
                        )
                    )
                )
                token = await challenges.finish(ctx, pending, method, seen, digest(device))
                if method == EMAIL_CODE_METHOD:
                    await new_device_notice(ctx, pending.account_id, seen)
        if codes is None:
            limiter.failed(client)
    if codes is None or token is None:
        raise Unauthorized("auth.second_factor_failed", MISSED)
    session_cookie(response, token, remember)
    cookie(response, DEVICE_COOKIE, device, int(DEVICE_LIFETIME.total_seconds()))
    forget(response, CHALLENGE_COOKIE)
    return SignedInOut(recovery_codes=codes)


async def new_device_notice(ctx: RequestContext, account: UUID, seen: SessionBrowser) -> None:
    who = (
        await ctx.db.execute(select(Account.email, Account.name).where(Account.id == account))
    ).one()
    at = ctx.now.astimezone(STAFF_ZONE).strftime("%d %b %Y, %H:%M IST")
    await emails.queue(
        ctx,
        account,
        EmailKind.NEW_DEVICE,
        who.email,
        name=who.name,
        device=device_label(seen.user_agent),
        ip=seen.ip_address or "unknown address",
        at=at,
    )


@router.post("/sign-in/email-code")
async def sign_in_with_email_code(
    body: EmailCodeCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request,
        response,
        EMAIL_CODE_METHOD,
        lambda ctx, found: challenges.use_email_code(ctx, found, body.code),
        (ChallengeKind.EMAIL_CODE,),
    )


@router.post("/sign-in/email-code/resend")
async def resend_email_code(request: Request) -> NextStepOut:
    async with challenged(request, ChallengeKind.EMAIL_CODE) as (ctx, pending):
        sent = await challenges.send_email_code(ctx, pending)
    if not sent:
        raise TooMany(
            "auth.sent_recently",
            "A code was sent less than a minute ago; check your inbox, then try again.",
            headers={"retry-after": str(int(RESEND_GAP.total_seconds()))},
        )
    return NextStepOut(next="email_code")


@router.post("/enrol/totp")
async def start_authenticator(request: Request) -> AuthenticatorSetupOut:
    async with challenged(request, ChallengeKind.ENROL) as (ctx, pending):
        setup = await challenges.start_totp(ctx, pending)
    return AuthenticatorSetupOut(secret=setup.secret, uri=setup.uri, qr_svg=setup.qr_svg)


@router.post("/enrol/totp/confirm")
async def confirm_authenticator(
    body: AuthenticatorCodeCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request,
        response,
        "totp",
        lambda ctx, found: challenges.confirm_totp(ctx, found, body.code),
        (ChallengeKind.ENROL,),
    )


@router.post("/enrol/passkey/options")
async def start_passkey(request: Request) -> PasskeyOptionsOut:
    async with challenged(request, ChallengeKind.ENROL) as (ctx, pending):
        return PasskeyOptionsOut(options=await challenges.start_passkey(ctx, pending))


@router.post("/enrol/passkey")
async def add_passkey(body: PasskeyCreate, request: Request, response: Response) -> SignedInOut:
    return await complete(
        request,
        response,
        "passkey",
        lambda ctx, found: challenges.add_passkey(ctx, found, body.credential, body.name),
        (ChallengeKind.ENROL,),
    )


@router.post("/sign-in/totp")
async def sign_in_with_authenticator(
    body: AuthenticatorCodeCreate, request: Request, response: Response
) -> SignedInOut:
    return await complete(
        request,
        response,
        "totp",
        lambda ctx, found: challenges.use_totp(ctx, found, body.code),
        (ChallengeKind.SECOND_FACTOR,),
    )


@router.post("/sign-in/passkey/options")
async def passkey_options(request: Request) -> PasskeyOptionsOut:
    async with challenged(request, ChallengeKind.SECOND_FACTOR) as (ctx, pending):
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
        (ChallengeKind.SECOND_FACTOR,),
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
        (ChallengeKind.SECOND_FACTOR,),
    )


@router.post("/sign-out")
async def sign_out(request: Request, response: Response) -> NextStepOut:
    engine = request.app.state.engine
    target = await locked_session(engine, request.cookies.get(COOKIE), signing_out=True)
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        ended = (await ctx.db.execute(END_SUPPORT, {"session": target.session_id})).scalar_one()
        if not ended:
            await revoke_session(
                ctx, target.session_id, target.account_id, RevokedBecause.SIGNED_OUT
            )
    forget(response, COOKIE)
    return NextStepOut(next="signed_out")


@router.get("/me")
async def me(ctx: Query) -> MeOut:
    if ctx.user_id is None or ctx.tenant_id is None or ctx.session_id is None:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    who = (
        await ctx.db.execute(select(Account.email, Account.name).where(Account.id == ctx.user_id))
    ).one()
    company = (await ctx.db.execute(COMPANY, {"tenant": ctx.tenant_id})).one()
    session = (
        await ctx.db.execute(
            select(AccountSession.remember, AccountSession.expires_at).where(
                AccountSession.id == ctx.session_id
            )
        )
    ).one()
    return MeOut(
        account_id=ctx.user_id,
        tenant_id=ctx.tenant_id,
        email=who.email,
        name=who.name,
        company=company.slug,
        company_name=company.name,
        session_id=ctx.session_id,
        remember=session.remember,
        expires_at=session.expires_at,
        idle_minutes=int(IDLE.total_seconds() // 60),
        capabilities=sorted(ctx.capabilities),
        withheld=sorted(ctx.withheld),
        impersonation=None
        if ctx.impersonation is None
        else ImpersonationBannerOut(
            by_name=ctx.impersonation.name,
            reason=ctx.impersonation.reason,
            ends_at=session.expires_at,
        ),
    )


@router.get("/proof-challenge")
async def proof_challenge(purpose: Purpose, request: Request) -> ProofChallengeOut:
    client, gate = client_key(request.scope), proof_gate(request)
    if not gate.required(purpose, client):
        return ProofChallengeOut(required=False, challenge=None)
    found = gate.issue(purpose, client, datetime.now(UTC))
    return ProofChallengeOut(
        required=True, challenge={"parameters": found.parameters, "signature": found.signature}
    )


@router.get("/csrf")
async def csrf(ctx: Query) -> CsrfOut:
    if ctx.session_id is None:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    return CsrfOut(token=csrf_token(ctx.session_id))


@router.get("/sessions")
async def sessions(ctx: Query) -> list[SessionOut]:
    return await own_sessions(ctx)


@router.post("/sessions/{session_id}/revoke")
async def revoke(session_id: UUID, ctx: Command, response: Response) -> NextStepOut:
    ctx.forbid_impersonation()
    if not await revoke_own_session(ctx, session_id):
        return NextStepOut(next="revoked")
    forget(response, COOKIE)
    return NextStepOut(next="signed_out")


@router.post("/sign-out-everywhere")
async def sign_out_everywhere(ctx: Command, request: Request, response: Response) -> NextStepOut:
    ctx.forbid_impersonation()
    await revoke_all_sessions(ctx, signed_in_account(ctx), device_hash(request))
    forget(response, COOKIE)
    return NextStepOut(next="signed_out")


@router.post("/sessions/sign-out-others")
async def sign_out_others(ctx: Command) -> RevokedCountOut:
    ctx.forbid_impersonation()
    return RevokedCountOut(revoked=await revoke_other_sessions(ctx, signed_in_account(ctx)))


@router.get("/sign-ins")
async def my_sign_ins(
    wanted: Annotated[HistoryFilter, QueryParam()], ctx: Query
) -> SecurityEventPage:
    return await history.own_history(ctx, wanted)


@router.get("/security-events")
async def security_events(
    wanted: Annotated[SecurityEventFilter, QueryParam()], ctx: Query
) -> SecurityEventPage:
    return await queries.security_log(ctx, wanted)


@router.get("/accounts/{account_id}/sessions")
async def account_sessions(account_id: UUID, ctx: Query) -> list[SessionOut]:
    return await queries.account_sessions(ctx, account_id)


@router.post("/accounts/{account_id}/sessions/{session_id}/revoke")
async def revoke_account_session(
    account_id: UUID, session_id: UUID, ctx: Command
) -> SessionsRevokedOut:
    return await service.revoke_account_session(ctx, account_id, session_id)


async def target_of(request: Request, who: Identity | None) -> Reauth:
    if who is not None and who.impersonation is not None:
        raise blocked()
    if who is None:
        return await locked_session(request.app.state.engine, request.cookies.get(COOKIE))
    if who.session_id is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    raw = request.cookies.get(COOKIE, "")
    return Reauth(who.session_id, who.tenant_id, who.actor.user_id, digest(raw))


async def reauthenticate(
    request: Request, response: Response, who: Identity | None, method: str, answer: Knows | str
) -> datetime:
    engine, client = request.app.state.engine, client_key(request.scope)
    target, step_up = await target_of(request, who), who is not None
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        tries = await claim_reauth(ctx, target)
        stored = await stored_password(ctx, target.account_id) if isinstance(answer, str) else None
    if tries is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    verified = isinstance(answer, str) and (await verify_password(answer, stored))[0]
    done, missed = (
        ("session.stepped_up", "session.step_up_failed")
        if step_up
        else ("session.unlocked", "session.unlock_failed")
    )
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        await lock_account(ctx, target.account_id)
        matched = verified if isinstance(answer, str) else await answer(ctx, target)
        rotated = await rotate_session(ctx, target, step_up=step_up) if matched else None
        if rotated is not None:
            await record(ctx, done, target.account_id, {"method": method})
        elif not matched:
            if tries >= FACTOR_FAILURES:
                await revoke_session(
                    ctx, target.session_id, target.account_id, RevokedBecause.TOO_MANY_TRIES
                )
            await guards.count_failure(ctx, target.account_id)
            await record(ctx, missed, target.account_id, {"method": method, "client": client})
        until = ctx.now + STEP_UP
    if not matched:
        client_failures(request).failed(client)
        if tries >= FACTOR_FAILURES:
            raise Unauthorized("auth.signed_out", "Too many wrong answers; sign in again.")
        raise Invalid(
            "auth.step_up_failed" if step_up else "auth.unlock_failed",
            MISSED,
            fields={FIELD[method]: "That did not match."},
        )
    if rotated is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    token, remember = rotated
    session_cookie(response, token, remember)
    return until


async def session_options(request: Request, who: Identity | None) -> PasskeyOptionsOut:
    target = await target_of(request, who)
    company = company_of(target.tenant_id, target.account_id)
    async with transaction(request.app.state.engine, company) as ctx:
        options = await challenges.session_passkey_options(
            ctx, target.session_id, target.account_id
        )
    return PasskeyOptionsOut(options=options)


def passkey(body: PasskeyAssertionCreate) -> Knows:
    return lambda ctx, target: challenges.session_passkey_matches(
        ctx, target.session_id, target.account_id, body.credential
    )


@router.post("/step-up/password")
async def step_up_with_password(
    body: UnlockCreate, request: Request, response: Response, who: Who
) -> StepUpOut:
    target = await target_of(request, who)
    company = company_of(target.tenant_id, target.account_id)
    async with transaction(request.app.state.engine, company, read_only=True) as ctx:
        factored = bool(await methods_of(ctx, target.account_id))
        strict = await second_factor_required(ctx)
    if factored or strict:
        raise Forbidden("auth.second_factor_needed", FACTOR_STEP_UP)
    until = await reauthenticate(request, response, who, "password", body.password)
    return StepUpOut(until=until)


@router.post("/step-up/totp")
async def step_up_with_authenticator(
    body: AuthenticatorCodeCreate, request: Request, response: Response, who: Who
) -> StepUpOut:
    until = await reauthenticate(
        request,
        response,
        who,
        "totp",
        lambda ctx, target: challenges.totp_matches(ctx, target.account_id, body.code),
    )
    return StepUpOut(until=until)


@router.post("/step-up/recovery-code")
async def step_up_with_recovery_code(
    body: RecoveryCodeCreate, request: Request, response: Response, who: Who
) -> StepUpOut:
    until = await reauthenticate(
        request,
        response,
        who,
        "recovery_code",
        lambda ctx, target: challenges.recovery_code_matches(ctx, target.account_id, body.code),
    )
    return StepUpOut(until=until)


@router.post("/step-up/passkey/options")
async def step_up_passkey_options(request: Request, who: Who) -> PasskeyOptionsOut:
    return await session_options(request, who)


@router.post("/step-up/passkey")
async def step_up_with_passkey(
    body: PasskeyAssertionCreate, request: Request, response: Response, who: Who
) -> StepUpOut:
    return StepUpOut(until=await reauthenticate(request, response, who, "passkey", passkey(body)))


@router.post("/unlock/password")
async def unlock_with_password(
    body: UnlockCreate, request: Request, response: Response
) -> NextStepOut:
    await reauthenticate(request, response, None, "password", body.password)
    return NextStepOut(next="unlocked")


@router.post("/unlock/passkey/options")
async def unlock_passkey_options(request: Request) -> PasskeyOptionsOut:
    return await session_options(request, None)


@router.post("/unlock/passkey")
async def unlock_with_passkey(
    body: PasskeyAssertionCreate, request: Request, response: Response
) -> NextStepOut:
    await reauthenticate(request, response, None, "passkey", passkey(body))
    return NextStepOut(next="unlocked")


@router.post("/accounts", status_code=201)
async def invite_account(body: InviteCreate, ctx: Command) -> InvitedOut:
    return await service.invite_account(ctx, body.email, body.name)


@router.post("/accounts/{account_id}/invite", status_code=202)
async def resend_invite(account_id: UUID, ctx: Command) -> InvitedOut:
    return await service.resend_invite(ctx, account_id)


@router.post("/accounts/{account_id}/sign-out")
async def sign_out_account(account_id: UUID, ctx: Command) -> SessionsRevokedOut:
    return await service.revoke_account_sessions(ctx, account_id)


@router.get("/second-factors")
async def own_second_factors(ctx: Query) -> SecondFactorsOut:
    return await second_factors.own_factors(ctx)


@router.post("/second-factors/totp")
async def start_own_authenticator(ctx: Command) -> AuthenticatorSetupOut:
    setup = await second_factors.start_authenticator(ctx)
    return AuthenticatorSetupOut(secret=setup.secret, uri=setup.uri, qr_svg=setup.qr_svg)


@router.post("/second-factors/totp/confirm")
async def confirm_own_authenticator(
    body: AuthenticatorCodeCreate, ctx: Command
) -> SecondFactorsOut:
    return await second_factors.confirm_authenticator(ctx, body.code)


@router.post("/second-factors/totp/remove")
async def remove_own_authenticator(ctx: Command) -> SecondFactorsOut:
    return await second_factors.remove_authenticator(ctx)


@router.post("/second-factors/passkeys/options")
async def own_passkey_options(ctx: Command) -> PasskeyOptionsOut:
    return PasskeyOptionsOut(options=await second_factors.passkey_options(ctx))


@router.post("/second-factors/passkeys", status_code=201)
async def add_own_passkey(body: PasskeyCreate, ctx: Command) -> SecondFactorsOut:
    return await second_factors.add_passkey(ctx, body.credential, body.name)


@router.post("/second-factors/passkeys/{passkey_id}/rename")
async def rename_own_passkey(
    passkey_id: UUID, body: PasskeyUpdate, ctx: Command
) -> SecondFactorsOut:
    return await second_factors.rename_passkey(ctx, passkey_id, body.name)


@router.post("/second-factors/passkeys/{passkey_id}/remove")
async def remove_own_passkey(passkey_id: UUID, ctx: Command) -> SecondFactorsOut:
    return await second_factors.remove_passkey(ctx, passkey_id)


@router.post("/second-factors/recovery-codes")
async def replace_recovery_codes(ctx: Command) -> RecoveryCodesOut:
    return await second_factors.replace_recovery_codes(ctx)


@router.post("/accounts/{account_id}/second-factor-resets", status_code=201)
async def request_second_factor_reset(
    account_id: UUID, body: SecondFactorResetCreate, ctx: Command, resolve: Resolver
) -> SecondFactorResetOut:
    return await service.request_second_factor_reset(ctx, account_id, body.identity_check, resolve)


@router.get("/second-factor-resets")
async def second_factor_resets(ctx: Query) -> list[SecondFactorResetOut]:
    return await queries.open_resets(ctx)


@router.get("/sign-in-policy")
async def sign_in_policy(ctx: Query) -> SignInPolicyOut:
    return await queries.sign_in_policy(ctx)


@router.post("/sign-in-policy/change")
async def change_sign_in_policy(body: SignInPolicyUpdate, ctx: Command) -> SignInPolicyOut:
    return await service.change_sign_in_policy(ctx, body)


@router.post("/second-factor-resets/{reset_id}/approve")
async def approve_second_factor_reset(reset_id: UUID, ctx: Command) -> SecondFactorResetOut:
    return await service.approve_second_factor_reset(ctx, reset_id)


@router.post("/second-factor-reset/complete")
async def complete_second_factor_reset(
    body: SecondFactorResetCompleteCreate, request: Request, response: Response, resolve: Resolver
) -> NextStepOut:
    await links.complete_second_factor_reset(
        request.app.state.engine, body, client_key(request.scope), device_hash(request), resolve
    )
    forget(response, COOKIE)
    return NextStepOut(next="sign_in")


@router.post("/links/check")
async def check_link(body: LinkCreate, request: Request) -> LinkOut:
    return await links.check_link(request.app.state.engine, body.token)


@router.post("/invite/accept")
async def accept_invite(body: LinkPasswordCreate, request: Request) -> NextStepOut:
    await links.accept_invite(request.app.state.engine, body.token, body.password)
    return NextStepOut(next="sign_in")


@router.post("/invite/renew", status_code=202)
async def renew_invite(body: LinkCreate, request: Request) -> NextStepOut:
    await links.renew_invite(request.app.state.engine, body.token)
    return NextStepOut(next="check_email")


def request_link(
    purpose: LinkPurpose,
    body: LinkRequestCreate,
    request: Request,
    tasks: BackgroundTasks,
    resolve: Resolve,
) -> NextStepOut:
    engine, client = request.app.state.engine, client_key(request.scope)
    asked, gate = PROOF_PURPOSE[purpose], proof_gate(request)
    gate.demand(asked, client, body.proof, datetime.now(UTC))
    gate.failed(asked, client)
    tasks.add_task(links.request_link, engine, purpose, body, client, resolve)
    return NextStepOut(next="check_email")


@router.post("/password-reset", status_code=202)
async def forgot_password(
    body: LinkRequestCreate, request: Request, tasks: BackgroundTasks, resolve: Resolver
) -> NextStepOut:
    return request_link(LinkPurpose.RESET, body, request, tasks, resolve)


@router.post("/password-reset/passkey-options")
async def reset_passkey_options(body: LinkCreate, request: Request) -> PasskeyOptionsOut:
    options = await links.reset_passkey_options(request.app.state.engine, body.token)
    return PasskeyOptionsOut(options=options)


def factor_of(body: PasswordResetCreate) -> tuple[str, Check] | None:
    code, recovery_code, credential = body.code, body.recovery_code, body.credential
    if code is not None:
        return "totp", lambda ctx, found: challenges.use_totp(ctx, found, code)
    if recovery_code is not None:
        return "recovery_code", lambda ctx, found: challenges.use_recovery_code(
            ctx, found, recovery_code
        )
    if credential is not None:
        return "passkey", lambda ctx, found: challenges.use_passkey(ctx, found, credential)
    return None


@router.post("/password-reset/complete")
async def complete_reset(
    body: PasswordResetCreate, request: Request, response: Response
) -> NextStepOut:
    await links.complete_reset(
        request.app.state.engine,
        body.token,
        body.password,
        factor_of(body),
        client_key(request.scope),
    )
    forget(response, COOKIE)
    return NextStepOut(next="sign_in")


@router.post("/recovery", status_code=202)
async def request_recovery(
    body: LinkRequestCreate, request: Request, tasks: BackgroundTasks, resolve: Resolver
) -> NextStepOut:
    return request_link(LinkPurpose.RECOVERY, body, request, tasks, resolve)


@router.post("/recovery/complete")
async def complete_recovery(
    body: RecoveryCompleteCreate, request: Request, response: Response, resolve: Resolver
) -> NextStepOut:
    await links.complete_recovery(
        request.app.state.engine, body, client_key(request.scope), device_hash(request), resolve
    )
    forget(response, COOKIE)
    return NextStepOut(next="sign_in")


@router.post("/password")
async def change_password(body: PasswordChangeCreate, request: Request, who: Who) -> NextStepOut:
    if who.impersonation is not None:
        raise blocked()
    await links.change_password(
        request.app.state.engine, who, body, client_key(request.scope), device_hash(request)
    )
    return NextStepOut(next="done")


@router.post("/email-change", status_code=202)
async def request_email_change(body: EmailChangeCreate, ctx: Command) -> NextStepOut:
    await links.request_email_change(ctx, body.email)
    return NextStepOut(next="check_email")


@router.post("/email-change/confirm")
async def confirm_email_change(body: LinkCreate, request: Request) -> NextStepOut:
    await links.confirm_email_change(request.app.state.engine, body.token)
    return NextStepOut(next="email_changed")


@router.post("/impersonation", status_code=201)
async def start_impersonation(
    body: ImpersonationCreate, ctx: Command, response: Response
) -> ImpersonationOut:
    started, token = await support.start(ctx, body)
    session_cookie(response, token, False)
    return started


@router.post("/impersonation/end")
async def end_impersonation(ctx: Command, response: Response) -> NextStepOut:
    await support.end(ctx)
    forget(response, COOKIE)
    return NextStepOut(next="signed_out")


@router.get("/support-access")
async def support_access(ctx: Query) -> list[SupportAccessOut]:
    return await support.open_grants(ctx)


@router.post("/support-access/grant", status_code=201)
async def grant_support_access(body: SupportAccessCreate, ctx: Command) -> SupportAccessOut:
    return await support.grant_access(ctx, body)


@router.post("/support-access/revoke")
async def revoke_support_access(ctx: Command) -> RevokedCountOut:
    return RevokedCountOut(revoked=await support.revoke_access(ctx))
