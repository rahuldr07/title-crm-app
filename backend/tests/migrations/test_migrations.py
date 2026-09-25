import io
import subprocess
import sys
from pathlib import Path

from alembic import command
from pytest_alembic.tests import (
    test_model_definitions_match_ddl,
    test_single_head_revision,
    test_up_down_consistency,
    test_upgrade,
)

from tests.conftest import migration_config

__all__ = [
    "test_model_definitions_match_ddl",
    "test_single_head_revision",
    "test_up_down_consistency",
    "test_upgrade",
]


def test_every_migration_passes_squawk(tmp_path: Path) -> None:
    config = migration_config()
    config.output_buffer = io.StringIO()
    command.upgrade(config, "head", sql=True)
    script = tmp_path / "migrations.sql"
    statements = config.output_buffer.getvalue().split(";\n")
    script.write_text(";\n".join(s for s in statements if "alembic_version" not in s))
    squawk = Path(sys.executable).parent / "squawk"
    result = subprocess.run([squawk, script], capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stdout + result.stderr
