import json
import logging
import subprocess
import sys
from collections.abc import Iterator

import pytest
import sentry_sdk
import structlog

from titlecrm.core.observability import REDACTED, configure_logging, configure_sentry, scrub


@pytest.fixture
def restored_logging() -> Iterator[None]:
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    yield
    root.handlers, root.level = handlers, level
    structlog.reset_defaults()
    structlog.contextvars.clear_contextvars()


def test_scrub_hides_secrets_at_any_depth_and_any_case() -> None:
    event = {"user": {"Password": "hunter2", "name": "Asha"}, "items": [{"otp": "123456"}]}
    assert scrub(event) == {
        "user": {"Password": REDACTED, "name": "Asha"},
        "items": [{"otp": REDACTED}],
    }


def test_json_logs_carry_the_bound_context_and_hide_secrets(
    restored_logging: None, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging(json=True)
    structlog.contextvars.bind_contextvars(request_id="req_1", tenant_id="t1")
    structlog.get_logger("titlecrm.test").info("signed in", password="hunter2")
    logging.getLogger("titlecrm.plain").warning("plain %s", "line")
    lines = [json.loads(line) for line in capsys.readouterr().err.splitlines()]
    assert lines[0]["event"] == "signed in"
    assert (lines[0]["request_id"], lines[0]["tenant_id"], lines[0]["password"]) == (
        "req_1",
        "t1",
        REDACTED,
    )
    assert (lines[1]["event"], lines[1]["request_id"]) == ("plain line", "req_1")


def test_sentry_stays_off_without_a_dsn() -> None:
    configure_sentry(None, "test")
    assert not sentry_sdk.get_client().is_active()


def test_sentry_with_a_dsn_keeps_locals_and_personal_data_out() -> None:
    probe = (
        "import sentry_sdk\n"
        "from titlecrm.core.observability import configure_sentry\n"
        "assert configure_sentry('https://key@o0.ingest.example.invalid/1', 'test')\n"
        "options = sentry_sdk.get_client().options\n"
        "print(options['include_local_variables'], options['send_default_pii'],"
        " options['before_send'].__name__)\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", probe], capture_output=True, text=True, check=True, timeout=60
    )
    assert result.stdout.split() == ["False", "False", "_before_send"]
