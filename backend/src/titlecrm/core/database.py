from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from contextvars import ContextVar
from dataclasses import replace

from sqlalchemy import Connection, event, make_url, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine
from sqlalchemy.orm import Session, SessionTransaction

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound

OPTIONS = (
    "-c TimeZone=UTC -c lock_timeout=5s -c statement_timeout=30s"
    " -c search_path=public,procrastinate"
)
SCOPE = text(
    "SELECT set_config('app.scope', :scope, true),"
    " set_config('app.tenant_id', :tenant, true),"
    " set_config('app.user_id', :user, true),"
    " set_config('app.request_id', :request, true),"
    " set_config('app.impersonator', :impersonator, true)"
)
FIRST_LOCK = text(
    "SELECT txid_current_if_assigned() IS NULL AND NOT EXISTS"
    " (SELECT FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory')"
)
ADVISORY_LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
SCHEMA_REVISION = "0074"
REVISION = text("SELECT version_num FROM alembic_version")
PRIVILEGED = text(
    "SELECT r.rolsuper OR r.rolbypassrls"
    " OR EXISTS (SELECT FROM pg_class c WHERE c.relpersistence <> 't'"
    " AND pg_has_role(r.oid, c.relowner, 'MEMBER'))"
    " FROM pg_roles r WHERE r.rolname = current_user"
)


OPEN: ContextVar[bool] = ContextVar("transaction_open", default=False)


class CompanySession(Session):
    pass


@event.listens_for(CompanySession, "after_begin")
def _scope(session: Session, transaction: SessionTransaction, connection: Connection) -> None:
    ctx: RequestContext = session.info["ctx"]
    if session.info["read_only"]:
        connection.exec_driver_sql("SET TRANSACTION READ ONLY")
    connection.execute(SCOPE, ctx.settings())


def create_engine(url: str) -> AsyncEngine:
    return create_async_engine(
        make_url(url).set(drivername="postgresql+psycopg"),
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"options": OPTIONS},
    )


@asynccontextmanager
async def transaction(
    engine: AsyncEngine, ctx: RequestContext, *, read_only: bool = False
) -> AsyncIterator[RequestContext]:
    session = AsyncSession(
        engine,
        sync_session_class=CompanySession,
        expire_on_commit=False,
        info={"ctx": ctx, "read_only": read_only},
    )
    token = OPEN.set(True)
    try:
        async with session, session.begin():
            yield replace(ctx, session=session)
    finally:
        OPEN.reset(token)


def outside_transaction(system: str) -> None:
    if OPEN.get():
        raise RuntimeError(f"{system} was called with a database transaction open")


async def advisory_lock(ctx: RequestContext, key: str) -> None:
    await ctx.db.execute(ADVISORY_LOCK, {"key": key})


async def get_or_404[T](
    ctx: RequestContext, model: type[T], id: object, error: NotFound, *, lock: bool = False
) -> T:
    found = await ctx.db.get(model, id, with_for_update=lock)
    if found is None:
        raise error
    return found


def constraint_of(error: IntegrityError) -> str | None:
    return getattr(getattr(error.orig, "diag", None), "constraint_name", None)


@asynccontextmanager
async def conflicts(ctx: RequestContext, known: Mapping[str, Conflict]) -> AsyncIterator[None]:
    try:
        async with ctx.db.begin_nested():
            yield
            await ctx.db.flush()
    except IntegrityError as error:
        found = known.get(constraint_of(error) or "")
        if found is None:
            raise
        raise found from error


async def lock_assignment(ctx: RequestContext) -> None:
    if not (await ctx.db.execute(FIRST_LOCK)).scalar_one():
        raise RuntimeError(
            "lock_assignment() must come before any write or lock in its transaction"
        )
    await advisory_lock(ctx, f"assignment:{ctx.tenant_id}")


async def refuse_privileged_role(engine: AsyncEngine) -> None:
    async with engine.connect() as connection:
        if (await connection.execute(PRIVILEGED)).scalar_one():
            raise RuntimeError(
                "the database role owns tables or bypasses row-level security;"
                " connect as the app role"
            )


async def revision(engine: AsyncEngine) -> str | None:
    async with engine.connect() as connection:
        return (await connection.execute(REVISION)).scalar_one_or_none()
