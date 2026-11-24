import logging
from collections.abc import Mapping, MutableMapping, Sequence
from typing import Any

import sentry_sdk
import structlog
from sentry_sdk.integrations.otlp import OTLPIntegration
from sentry_sdk.types import Event, Hint

SECRET = {
    "password",
    "new_password",
    "current_password",
    "otp",
    "code",
    "recovery_code",
    "reset_code",
    "token",
    "authorization",
    "cookie",
    "set-cookie",
    "pan",
    "aadhaar",
    "bank_account",
    "ifsc",
    "bank_ifsc",
    "bank_account_name",
    "uan",
    "esic_number",
    "annual_ctc",
    "csv",
    "database_url",
}
REDACTED = "[redacted]"
TRACED = 0.1
UNTRACED = "/api/chat/stream"


SECRET_ENDINGS = ("_token", "_secret", "_password", "_key", "-key", "database_url")


def secret(key: object) -> bool:
    name = str(key).lower()
    return name in SECRET or name.endswith(SECRET_ENDINGS)


def scrub(value: Any) -> Any:
    if isinstance(value, Mapping):
        return {key: REDACTED if secret(key) else scrub(item) for key, item in value.items()}
    if isinstance(value, tuple):
        return tuple(scrub(item) for item in value)
    if isinstance(value, Sequence) and not isinstance(value, str | bytes):
        return [scrub(item) for item in value]
    return value


def _redact(logger: Any, method: str, event: MutableMapping[str, Any]) -> Mapping[str, Any]:
    return scrub(event)


def _no_query(record: logging.LogRecord) -> bool:
    match record.args:
        case (client, method, path, *rest):
            record.args = (client, method, str(path).partition("?")[0], *rest)
    return True


def configure_logging(*, json: bool) -> None:
    shared = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.stdlib.add_logger_name,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        _redact,
    ]
    renderer = (
        structlog.processors.JSONRenderer() if json else structlog.dev.ConsoleRenderer(colors=False)
    )
    handler = logging.StreamHandler()
    handler.setFormatter(
        structlog.stdlib.ProcessorFormatter(
            foreign_pre_chain=shared,
            processors=[
                structlog.stdlib.ProcessorFormatter.remove_processors_meta,
                structlog.processors.format_exc_info,
                renderer,
            ],
        )
    )
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        library = logging.getLogger(name)
        library.handlers.clear()
        library.propagate = True
    logging.getLogger("uvicorn.access").addFilter(_no_query)
    logging.getLogger("httpx2").setLevel(logging.WARNING)
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(logging.INFO)
    structlog.configure(
        processors=[*shared, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )


def _before_send(event: Event, hint: Hint) -> Event:
    event = scrub(event)
    if request := event.get("request"):
        request["query_string"] = ""
        if "url" in request:
            request["url"] = str(request["url"]).partition("?")[0]
    return event


def _sampled(context: dict[str, Any]) -> float:
    return 0.0 if context.get("asgi_scope", {}).get("path") == UNTRACED else TRACED


def configure_sentry(dsn: str | None, environment: str) -> bool:
    if not dsn:
        return False
    sentry_sdk.init(
        dsn=dsn,
        environment=environment,
        send_default_pii=False,
        include_local_variables=False,
        max_request_body_size="never",
        traces_sampler=_sampled,
        before_send=_before_send,
        before_send_transaction=_before_send,
        integrations=[OTLPIntegration()],
    )
    return True
