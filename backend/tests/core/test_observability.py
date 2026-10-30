import json
import logging
import os
import subprocess
import sys
from collections.abc import Iterator

import httpx2
import pytest
import sentry_sdk
import structlog

from titlecrm.core.observability import REDACTED, configure_logging, configure_sentry, scrub
from titlecrm.infrastructure import pwned


@pytest.fixture
def restored_logging() -> Iterator[None]:
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    yield
    root.handlers, root.level = handlers, level
    structlog.reset_defaults()
    structlog.contextvars.clear_contextvars()


def test_scrub_hides_compound_secret_names_and_keeps_tuples() -> None:
    event = {"access_token": "t", "api_key": "k", "client_secret": "s", "company": "Acme"}
    assert scrub(event) == {
        "access_token": REDACTED,
        "api_key": REDACTED,
        "client_secret": REDACTED,
        "company": "Acme",
    }
    assert scrub(("a", {"otp": "1"})) == ("a", {"otp": REDACTED})


def test_scrub_hides_second_factor_codes_sent_as_a_request_body() -> None:
    event = {"request": {"data": {"code": "ABCD-EFGH", "reset_code": "0123-4567", "name": "x"}}}
    assert scrub(event) == {
        "request": {"data": {"code": REDACTED, "reset_code": REDACTED, "name": "x"}}
    }


def test_a_traceback_logged_after_its_except_block_is_kept(
    restored_logging: None, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging(json=True)
    try:
        raise LookupError("lost")
    except LookupError as error:
        saved = (type(error), error, error.__traceback__)
    logging.getLogger("titlecrm.test").error("later", exc_info=saved)
    line = json.loads(capsys.readouterr().err.splitlines()[-1])
    assert "LookupError: lost" in line["exception"]


def test_uvicorn_lines_go_through_the_same_format(
    restored_logging: None, capsys: pytest.CaptureFixture[str]
) -> None:
    access = logging.getLogger("uvicorn.access")
    access.addHandler(logging.StreamHandler())
    access.propagate = False
    configure_logging(json=True)
    access.info("GET /api/x?token=abc")
    line = json.loads(capsys.readouterr().err.splitlines()[-1])
    assert (access.handlers, access.propagate, line["event"]) == ([], True, "GET /api/x?token=abc")


def test_access_lines_drop_the_query_string(
    restored_logging: None, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging(json=True)
    logging.getLogger("uvicorn.access").info(
        '%s - "%s %s HTTP/%s" %d', "10.0.0.1:5", "GET", "/api/people?email=a@b.example", "1.1", 200
    )
    line = json.loads(capsys.readouterr().err.splitlines()[-1])
    assert line["event"] == '10.0.0.1:5 - "GET /api/people HTTP/1.1" 200'


async def test_a_breach_check_logs_no_part_of_the_password_hash(
    restored_logging: None, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    configure_logging(json=True)
    monkeypatch.setattr(pwned, "TRANSPORT", httpx2.MockTransport(lambda _: httpx2.Response(200)))
    assert await pwned.breached("lantern orbit mangrove quietly") is False
    assert "/range/" not in capsys.readouterr().err


def test_the_worker_reports_to_sentry_when_a_dsn_is_set() -> None:
    probe = "import sentry_sdk, titlecrm.worker\nprint(sentry_sdk.get_client().is_active())\n"
    env = os.environ | {
        "TITLECRM_ENVIRONMENT": "test",
        "TITLECRM_DATABASE_URL": "postgresql://app@localhost/titlecrm",
        "TITLECRM_SENTRY_DSN": "https://key@o0.ingest.example.invalid/1",
    }
    result = subprocess.run(
        [sys.executable, "-c", probe],
        env=env,
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    assert result.stdout.strip() == "True"


def test_the_api_traces_requests_when_a_dsn_is_set(app_url: str) -> None:
    probe = (
        "from fastapi.testclient import TestClient\n"
        "from opentelemetry.instrumentation.asgi import OpenTelemetryMiddleware\n"
        "from titlecrm.main import create_app\n"
        "app = create_app()\n"
        "with TestClient(app):\n"
        "    layer, found = app.middleware_stack, False\n"
        "    while layer is not None and not found:\n"
        "        found = isinstance(layer, OpenTelemetryMiddleware)\n"
        "        layer = getattr(layer, 'app', None)\n"
        "print(found)\n"
    )
    env = os.environ | {
        "TITLECRM_ENVIRONMENT": "test",
        "TITLECRM_DATABASE_URL": app_url,
        "TITLECRM_SENTRY_DSN": "https://key@o0.ingest.example.invalid/1",
    }
    result = subprocess.run(
        [sys.executable, "-c", probe],
        env=env,
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    assert result.stdout.strip().splitlines()[-1] == "True"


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
        " options['before_send'].__name__, options['max_request_body_size'])\n"
        "request = {'url': 'https://x.example/api/people?email=a', 'query_string': 'email=a'}\n"
        "for hook in ('before_send', 'before_send_transaction'):\n"
        "    print(options[hook]({'request': dict(request)}, {})['request'])\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", probe], capture_output=True, text=True, check=True, timeout=60
    )
    lines = result.stdout.splitlines()
    assert lines[0].split() == ["False", "False", "_before_send", "never"]
    assert lines[1:] == ["{'url': 'https://x.example/api/people', 'query_string': ''}"] * 2


def test_scrub_hides_pay_fields_and_the_import_file_sent_as_a_request_body() -> None:
    body = {
        "pan": "ABCDE1234F",
        "uan": "100000000001",
        "esic_number": "1234567890",
        "bank_account": "123456789012",
        "bank_ifsc": "HDFC0001234",
        "bank_account_name": "Uma Sankar",
        "annual_ctc": "340000.00",
        "csv": "name,email\nUma,uma@k.example",
        "tax_regime": "old",
    }
    assert scrub({"request": {"data": body}}) == {
        "request": {"data": {**dict.fromkeys(body, REDACTED), "tax_regime": "old"}}
    }
