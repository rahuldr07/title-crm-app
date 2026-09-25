import sys
from pathlib import Path

import yaml

from titlecrm.main import create_app

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "openapi.yaml"


def render() -> str:
    return yaml.safe_dump(create_app().openapi(), sort_keys=False, allow_unicode=True, width=100)


def main() -> int:
    if sys.argv[1:] == ["--check"]:
        if CONTRACT.read_text(encoding="utf-8") != render():
            print(f"{CONTRACT} is stale; run uv run python scripts/contract.py")
            return 1
        return 0
    CONTRACT.write_text(render(), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
