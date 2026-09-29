from pydantic import ValidationError

from titlecrm.core import inbound, schedules
from titlecrm.core.config import Settings, settings, unsendable
from titlecrm.core.jobs import app
from titlecrm.core.observability import configure_logging, configure_sentry
from titlecrm.metadata import load


def configured() -> Settings | None:
    try:
        return settings()
    except ValidationError:
        return None


found = configured()
if found is not None and found.environment in {"staging", "production"}:
    missing = unsendable(found)
    if missing:
        raise RuntimeError(f"{', '.join(missing)} must be set for the worker to send email")
configure_logging(json=found is not None and found.environment in {"staging", "production"})
if found is not None and found.sentry_dsn is not None:
    configure_sentry(found.sentry_dsn.get_secret_value(), found.environment)
load("models")
load("jobs")

__all__ = ["app", "inbound", "schedules"]
