import subprocess
import sys

import pytest

from tests.architecture.test_source import BACKEND

PROBE = """
import {entry}
from titlecrm.core.orm import Base
import titlecrm.metadata
mapped = set(Base.metadata.tables)
print(sorted(set(titlecrm.metadata.metadata().tables) - mapped))
"""


@pytest.mark.parametrize("entry", ["titlecrm.main", "titlecrm.worker"])
def test_each_process_maps_every_table_before_its_first_request(
    entry: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "development")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", "postgresql://probe:probe@localhost/probe")
    found = subprocess.run(
        [sys.executable, "-c", PROBE.format(entry=entry)],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        check=True,
    )
    assert found.stdout.strip() == "[]"
