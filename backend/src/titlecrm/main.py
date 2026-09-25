from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from titlecrm.core.config import settings
from titlecrm.core.database import create_engine, refuse_privileged_role
from titlecrm.core.errors import install_problem_handlers
from titlecrm.core.middleware import RequestIdMiddleware


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    engine = create_engine(settings().database_url.get_secret_value())
    try:
        await refuse_privileged_role(engine)
        app.state.engine = engine
        yield
    finally:
        await engine.dispose()


def create_app() -> FastAPI:
    app = FastAPI(title="Title CRM", lifespan=lifespan)
    install_problem_handlers(app)
    app.add_middleware(RequestIdMiddleware)

    @app.get("/health/live")
    async def live() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
