import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.routing import APIRoute
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
from sqlalchemy.exc import SQLAlchemyError

from titlecrm.core import crypto
from titlecrm.core.config import settings, unguarded, unsendable, unstorable
from titlecrm.core.database import (
    SCHEMA_REVISION,
    create_engine,
    refuse_privileged_role,
    revision,
)
from titlecrm.core.errors import PROBLEM_RESPONSES, NotReady, install_problem_handlers
from titlecrm.core.live import Hub
from titlecrm.core.middleware import (
    BodyLimitMiddleware,
    CrossSiteMiddleware,
    FloodLimitMiddleware,
    RequestIdMiddleware,
)
from titlecrm.core.observability import configure_logging, configure_sentry
from titlecrm.core.schemas import ProblemOut
from titlecrm.infrastructure import pwned
from titlecrm.metadata import load
from titlecrm.modules.appearance.router import router as appearance_router
from titlecrm.modules.attendance.router import router as attendance_router
from titlecrm.modules.audit.router import router as audit_router
from titlecrm.modules.auth import dependencies as auth_dependencies
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.proofs import Gate
from titlecrm.modules.auth.router import router as auth_router
from titlecrm.modules.chat.router import router as chat_router
from titlecrm.modules.clients.router import clients_router, products_router, rates_router
from titlecrm.modules.company.router import router as company_router
from titlecrm.modules.company.router import statuses_router, workflow_router
from titlecrm.modules.counties.router import router as counties_router
from titlecrm.modules.intake.router import hooks_router as intake_hooks_router
from titlecrm.modules.intake.router import router as intake_router
from titlecrm.modules.invoices.router import router as invoices_router
from titlecrm.modules.leads.router import leads_router
from titlecrm.modules.leave.router import router as leave_router
from titlecrm.modules.loans.router import router as loans_router
from titlecrm.modules.notifications.router import router as notifications_router
from titlecrm.modules.orders.router import assignment_router as assignment_reads_router
from titlecrm.modules.orders.router import quality_router
from titlecrm.modules.orders.router import router as orders_router
from titlecrm.modules.payroll.router import router as payroll_router
from titlecrm.modules.payroll.router import slips_router as payslips_router
from titlecrm.modules.permissions import capabilities_of
from titlecrm.modules.permissions.router import router as permissions_router
from titlecrm.modules.petty_cash.router import router as petty_cash_router
from titlecrm.modules.privacy.router import router as privacy_router
from titlecrm.modules.recruitment.router import router as recruitment_router
from titlecrm.modules.reports.router import router as reports_router
from titlecrm.modules.search.router import router as search_router
from titlecrm.modules.sla.router import router as sla_router
from titlecrm.modules.sla.router import settings_router as sla_settings_router
from titlecrm.modules.staff.router import departments_router
from titlecrm.modules.staff.router import router as staff_router
from titlecrm.modules.tenants.guard import PlatformGuard
from titlecrm.modules.tenants.router import company_router as company_exports_router
from titlecrm.modules.tenants.router import router as platform_router

SECRET_LENGTH = 32


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    configured = settings()
    if configured.deployed:
        crypto.master()
        missing = [
            name
            for name, value in (
                ("TITLECRM_SESSION_SECRET", configured.session_secret),
                ("TITLECRM_PASSWORD_PEPPER", configured.password_pepper),
            )
            if value is None or len(value.get_secret_value()) < SECRET_LENGTH
        ]
        if not configured.allowed_origins:
            missing.append("TITLECRM_ALLOWED_ORIGINS")
        if configured.passkey_rp_id is None:
            missing.append("TITLECRM_PASSKEY_RP_ID")
        if not configured.forwarded_allow_ips or "*" in configured.forwarded_allow_ips:
            missing.append("FORWARDED_ALLOW_IPS")
        base = configured.app_base_url
        if not base.startswith("https://") or base.endswith("/"):
            missing.append("TITLECRM_APP_BASE_URL")
        missing += unsendable(configured)
        missing += unstorable(configured)
        missing += unguarded(configured)
        if missing:
            detail = (
                "must be set outside development, secrets at least 32 characters long,"
                " FORWARDED_ALLOW_IPS without * and TITLECRM_APP_BASE_URL on https:// without"
                " a trailing /, and TITLECRM_ALTCHA_ENABLED true"
            )
            raise RuntimeError(f"{', '.join(missing)} {detail}")
    configure_logging(json=configured.deployed)
    dsn = configured.sentry_dsn
    traced = configure_sentry(dsn.get_secret_value() if dsn else None, configured.environment)
    engine = create_engine(configured.database_url.get_secret_value())
    if traced:
        FastAPIInstrumentor.instrument_app(app, excluded_urls="/api/chat/stream")
        app.middleware_stack = app.build_middleware_stack()
        SQLAlchemyInstrumentor().instrument(engine=engine.sync_engine)
    hub = Hub()
    try:
        await refuse_privileged_role(engine)
        app.state.engine = engine
        app.state.hub = hub
        hub.start(configured.listen_url)
        async with pwned.shared():
            yield
    finally:
        await hub.stop()
        await engine.dispose()


def operation_id(route: APIRoute) -> str:
    return f"{route.tags[0]}_{route.name}"


ROUTERS = (
    auth_router,
    permissions_router,
    audit_router,
    company_router,
    counties_router,
    statuses_router,
    workflow_router,
    clients_router,
    products_router,
    rates_router,
    sla_router,
    sla_settings_router,
    orders_router,
    assignment_reads_router,
    staff_router,
    departments_router,
    quality_router,
    invoices_router,
    leads_router,
    reports_router,
    search_router,
    attendance_router,
    notifications_router,
    appearance_router,
    leave_router,
    privacy_router,
    platform_router,
    company_exports_router,
    payroll_router,
    payslips_router,
    loans_router,
    petty_cash_router,
    chat_router,
    recruitment_router,
    intake_router,
    intake_hooks_router,
)


def create_app() -> FastAPI:
    load("models")
    load("jobs")
    app = FastAPI(
        title="Title CRM",
        version="1",
        lifespan=lifespan,
        generate_unique_id_function=operation_id,
        responses=PROBLEM_RESPONSES,
        separate_input_output_schemas=False,
        openapi_url="/openapi.json"
        if os.environ.get("TITLECRM_ENVIRONMENT") in {"development", "test"}
        else None,
    )
    install_problem_handlers(app)
    app.state.identify = auth_dependencies.identify
    app.state.resolve = capabilities_of
    app.state.client_failures = ClientFailures()
    app.state.proof_gate = Gate()
    app.state.platform_guard = PlatformGuard()
    for router in ROUTERS:
        app.include_router(router)
    app.add_middleware(CrossSiteMiddleware)
    app.add_middleware(BodyLimitMiddleware)
    app.add_middleware(FloodLimitMiddleware)
    app.add_middleware(RequestIdMiddleware)

    @app.get("/health/live", tags=["health"])
    async def live() -> dict[str, str]:
        return {"status": "ok"}

    @app.get(
        "/health/ready",
        tags=["health"],
        responses={503: PROBLEM_RESPONSES[500] | {"description": "Service Unavailable"}},
    )
    async def ready(request: Request) -> dict[str, str]:
        try:
            current = await revision(request.app.state.engine)
        except (SQLAlchemyError, OSError) as error:
            raise NotReady("database_unreachable", "The database does not answer.") from error
        if current is None or current < SCHEMA_REVISION:
            raise NotReady("migration_pending", "The database is behind this release.")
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
