import unicodedata

from fastapi import APIRouter, Request, Response
from sqlalchemy import text

from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Command, Query
from titlecrm.core.errors import Conflict, Unauthorized
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE, csrf_token
from titlecrm.modules.auth.flows import open_challenge, record, revoke_session
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.auth.rules import CHALLENGE_LIFETIME
from titlecrm.modules.auth.schemas import CsrfOut, MeOut, NextStepOut, PasswordSignInCreate

router = APIRouter(prefix="/api/auth", tags=["auth"])
FIND = text("SELECT * FROM find_accounts(:email)")
FAILED = "Those details do not match an account; check them or reset your password."


def cookie(response: Response, name: str, value: str, max_age: int | None = None) -> None:
    response.set_cookie(
        name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="strict"
    )


@router.post("/sign-in/password")
async def sign_in_with_password(
    body: PasswordSignInCreate, request: Request, response: Response
) -> NextStepOut:
    email = unicodedata.normalize("NFC", body.email).strip().casefold()
    engine = request.app.state.engine
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.sign_in"))
    async with transaction(engine, anonymous) as ctx:
        candidates = (await ctx.db.execute(FIND, {"email": email})).all()
    if body.company is not None:
        candidates = [row for row in candidates if row.company == body.company]
    matched = []
    for row in candidates or [None]:
        ok, _ = await verify_password(body.password, row.password_hash if row else None)
        if ok and row is not None:
            matched.append(row)
    if not matched:
        async with transaction(engine, anonymous) as ctx:
            await record(ctx, "sign_in.failed", None, {"reason": "password"})
        raise Unauthorized("auth.sign_in_failed", FAILED)
    if len(matched) > 1:
        raise Conflict(
            "auth.choose_company",
            "This email signs in to more than one company; choose one.",
            fields={"company": ", ".join(row.company for row in matched)},
        )
    account = matched[0]
    company = RequestContext(
        scope=Scope.TENANT, actor=UserActor(account.account_id), tenant_id=account.tenant_id
    )
    async with transaction(engine, company) as ctx:
        challenge = await open_challenge(ctx, account.account_id)
        await record(ctx, "sign_in.password_ok", account.account_id)
    cookie(response, CHALLENGE_COOKIE, challenge, int(CHALLENGE_LIFETIME.total_seconds()))
    return NextStepOut(next="second_factor")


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
