import os
import subprocess
import sys

WORKER = [sys.executable, "-m", "procrastinate", "--app=titlecrm.worker.app", "worker"]


def run(arguments: list[str], env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [*WORKER, *arguments], env=env, capture_output=True, text=True, check=False, timeout=60
    )


def without_settings() -> dict[str, str]:
    return {name: value for name, value in os.environ.items() if not name.startswith("TITLECRM_")}


def test_the_worker_app_loads_every_job() -> None:
    assert run(["--help"], without_settings()).returncode == 0


def test_the_worker_refuses_to_start_without_settings() -> None:
    result = run(["--one-shot"], without_settings())
    assert result.returncode != 0
    assert "database_url" in result.stdout + result.stderr


def test_a_staging_worker_refuses_to_start_without_a_sender_or_resend_key() -> None:
    staging = without_settings() | {
        "TITLECRM_ENVIRONMENT": "staging",
        "TITLECRM_DATABASE_URL": "postgresql://app@localhost/titlecrm",
    }
    result = run(["--one-shot"], staging)
    assert result.returncode != 0
    assert "TITLECRM_EMAIL_FROM, TITLECRM_RESEND_API_KEY" in result.stdout + result.stderr
