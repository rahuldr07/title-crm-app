import json
from pathlib import Path
from typing import Any

import pytest

from tests.golden.adapters import ADAPTERS, PENDING

ROOT = Path(__file__).parent
FILES = sorted(p for p in ROOT.glob("*/*.json"))


def name_of(path: Path) -> str:
    return f"{path.parent.name}/{path.stem}"


def load() -> list[Any]:
    found: list[Any] = []
    for path in FILES:
        name = name_of(path)
        if name not in ADAPTERS:
            continue
        body = json.loads(path.read_text())
        fixture = body.get("fixture")
        for case in body["cases"]:
            found.append(pytest.param(name, fixture, case, id=f"{name}:{case['id']}"))
    return found


def test_every_golden_file_has_a_port_or_a_reason() -> None:
    names = {name_of(path) for path in FILES}
    assert names - set(ADAPTERS) - set(PENDING) == set()
    assert set(ADAPTERS) - names == set()
    assert not set(PENDING) & set(ADAPTERS)


def test_every_divergence_names_its_defect() -> None:
    for path in FILES:
        for case in json.loads(path.read_text())["cases"]:
            assert ("python" in case) == ("why" in case), (path.name, case["id"])
            assert case.get("python") != case["output"] or "python" not in case, (
                path.name,
                case["id"],
            )
            if "why" in case:
                assert case["why"].strip(), (path.name, case["id"])


@pytest.mark.parametrize(("name", "fixture", "case"), load())
def test_the_python_port_matches_the_prototype(name: str, fixture: Any, case: Any) -> None:
    expected = case["python"] if "why" in case else case["output"]
    assert ADAPTERS[name](fixture, case) == expected
