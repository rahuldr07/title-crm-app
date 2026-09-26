import io
import subprocess
import sys
from pathlib import Path

import procrastinate
from alembic import command
from alembic.script import ScriptDirectory
from pytest_alembic.tests import (
    test_model_definitions_match_ddl,
    test_single_head_revision,
    test_up_down_consistency,
    test_upgrade,
)

from tests.conftest import migration_config
from titlecrm.core.database import SCHEMA_REVISION

VENDORED = {"0003"}
EXCLUDED = {
    "0010": ("constraint-missing-not-valid",),
    "0011": ("require-concurrent-index-creation",),
}

__all__ = [
    "test_model_definitions_match_ddl",
    "test_single_head_revision",
    "test_up_down_consistency",
    "test_upgrade",
]


def offline_sql(start: str, end: str) -> str:
    config = migration_config()
    config.output_buffer = io.StringIO()
    command.upgrade(config, f"{start}:{end}", sql=True)
    statements = config.output_buffer.getvalue().split(";\n")
    return ";\n".join(s for s in statements if "alembic_version" not in s)


def test_every_migration_passes_squawk(tmp_path: Path) -> None:
    scripts = ScriptDirectory.from_config(migration_config())
    groups: dict[tuple[str, ...], list[Path]] = {}
    for revision in scripts.walk_revisions():
        if revision.revision in VENDORED:
            continue
        down = revision.down_revision
        start = down if isinstance(down, str) else "base"
        script = tmp_path / f"{revision.revision}.sql"
        script.write_text(offline_sql(start, revision.revision))
        groups.setdefault(EXCLUDED.get(revision.revision, ()), []).append(script)
    squawk = Path(sys.executable).parent / "squawk"
    for rules, files in groups.items():
        excluded = [f"--exclude={rule}" for rule in rules]
        result = subprocess.run(
            [squawk, *excluded, *files], capture_output=True, text=True, check=False
        )
        assert result.returncode == 0, result.stdout + result.stderr


def test_the_vendored_job_schema_matches_the_installed_procrastinate() -> None:
    installed = (Path(procrastinate.__file__).parent / "sql" / "schema.sql").read_text()
    vendored = (
        Path(__file__).parents[2] / "migrations" / "sql" / "procrastinate_3_9_0.sql"
    ).read_text()
    assert [line for line in vendored.splitlines() if line] == [
        stripped for line in installed.splitlines() if (stripped := strip_comment(line))
    ]


def strip_comment(line: str) -> str:
    kept: list[str] = []
    quoted = False
    for index, character in enumerate(line):
        if character == "'":
            quoted = not quoted
        if not quoted and line.startswith("--", index):
            break
        kept.append(character)
    return "".join(kept).rstrip()


def test_the_code_expects_the_latest_revision() -> None:
    assert ScriptDirectory.from_config(migration_config()).get_current_head() == SCHEMA_REVISION
