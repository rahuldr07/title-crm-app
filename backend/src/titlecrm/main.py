from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.routing import APIRoute

from titlecrm.core.config import settings
from titlecrm.core.database import create_engine, refuse_privileged_role
from titlecrm.core.errors import PROBLEM_RESPONSES, install_problem_handlers
from titlecrm.core.middleware import RequestIdMiddleware
from titlecrm.core.schemas import ProblemOut
from titlecrm.metadata import load


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    engine = create_engine(settings().database_url.get_secret_value())
    try:
        await refuse_privileged_role(engine)
        app.state.engine = engine
        yield
    finally:
        await engine.dispose()


def operation_id(route: APIRoute) -> str:
    return f"{route.tags[0]}_{route.name}"


def create_app() -> FastAPI:
    load("jobs")
    app = FastAPI(
        title="Title CRM",
        version="1",
        lifespan=lifespan,
        generate_unique_id_function=operation_id,
        responses=PROBLEM_RESPONSES,
        separate_input_output_schemas=False,
    )
    install_problem_handlers(app)
    app.add_middleware(RequestIdMiddleware)

    @app.get("/health/live", tags=["health"])
    async def live() -> dict[str, str]:
        return {"status": "ok"}

    original = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            schema = original()
            components = schema.setdefault("components", {}).setdefault("schemas", {})
            components["ProblemOut"] = ProblemOut.model_json_schema()
            app.openapi_schema = schema
        return app.openapi_schema

    app.openapi = openapi
    return app


app = create_app()
