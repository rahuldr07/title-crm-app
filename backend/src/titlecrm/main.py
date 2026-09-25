from fastapi import FastAPI

from titlecrm.core.errors import install_problem_handlers
from titlecrm.core.middleware import RequestIdMiddleware


def create_app() -> FastAPI:
    app = FastAPI(title="Title CRM")
    install_problem_handlers(app)
    app.add_middleware(RequestIdMiddleware)

    @app.get("/health/live")
    async def live() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
