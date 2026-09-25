import os

from titlecrm.core import inbound, schedules
from titlecrm.core.jobs import app
from titlecrm.core.observability import configure_logging
from titlecrm.metadata import load

configure_logging(json=os.environ.get("TITLECRM_ENVIRONMENT") in {"staging", "production"})
load("jobs")

__all__ = ["app", "inbound", "schedules"]
