import os
import subprocess
import sys

COMMAND = [sys.executable, "-m", "procrastinate", "--app=titlecrm.worker.app", "worker", "--help"]


def start(env: dict[str, str]) -> int:
    return subprocess.run(COMMAND, env=env, capture_output=True, check=False).returncode


def test_the_worker_loads_with_its_settings() -> None:
    url = "postgresql://app@localhost:5432/titlecrm"
    assert start(os.environ | {"TITLECRM_ENVIRONMENT": "test", "TITLECRM_DATABASE_URL": url}) == 0


def test_the_worker_refuses_to_start_without_settings() -> None:
    env = {name: value for name, value in os.environ.items() if not name.startswith("TITLECRM_")}
    assert start(env) != 0
