import ast
import io
import subprocess
import sys
import tokenize
from pathlib import Path

import pytest
from sqlalchemy import Engine, text

from titlecrm.core.catalogue import PERMISSIONS
from titlecrm.core.jobs import app
from titlecrm.metadata import load

BACKEND = Path(__file__).parents[2]
SCANNED = {".py", ".toml", ".yml", ".yaml", ".cfg", ".ini", ".sql"}
HASH_FILES = {"Dockerfile", ".dockerignore", ".gitignore", ".python-version"}
PACKAGE = "titlecrm.modules"
AWAITING_CALLER: set[str] = {
    "titlecrm.modules.leave.on_leave",
}


def missing_require(source: str, exported: set[str] | None = None) -> list[str]:
    found: list[str] = []
    for node in ast.parse(source).body:
        if not isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef) or node.name.startswith(
            "_"
        ):
            continue
        if node.name in (exported or set()):
            continue
        first = node.body[0]
        call = first.value if isinstance(first, ast.Expr) else None
        if not (
            isinstance(call, ast.Call)
            and isinstance(call.func, ast.Attribute)
            and isinstance(call.func.value, ast.Name)
            and call.func.value.id == "ctx"
            and call.func.attr in {"require", "require_platform", "require_member"}
        ):
            found.append(node.name)
    return found


def exports(init_source: str) -> dict[str, str]:
    return {
        alias.asname or alias.name: node.module
        for node in ast.parse(init_source).body
        if isinstance(node, ast.ImportFrom) and node.module
        for alias in node.names
    }


def imported_names(source: str, module: str) -> set[str]:
    return {
        alias.name
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.ImportFrom) and node.module == module
        for alias in node.names
    }


def returned_names(source: str, function: str) -> set[str]:
    for node in ast.parse(source).body:
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef) and node.name == function:
            return {
                name.id
                for name in ast.walk(node.returns or ast.Constant(None))
                if isinstance(name, ast.Name)
            }
    return set()


def classes(source: str) -> set[str]:
    return {node.name for node in ast.parse(source).body if isinstance(node, ast.ClassDef)}


def export_problems(src: Path) -> list[str]:
    modules = src / "titlecrm/modules"
    sources = {path: path.read_text() for path in src.rglob("*.py")}
    orm = {
        name for path, text in sources.items() if path.name == "models.py" for name in classes(text)
    }
    found: list[str] = []
    for init in modules.glob("*/__init__.py"):
        module = f"{PACKAGE}.{init.parent.name}"
        outside = [text for path, text in sources.items() if init.parent not in path.parents]
        callers = set().union(*(imported_names(text, module) for text in outside))
        for name, origin in exports(init.read_text()).items():
            if name not in callers and f"{module}.{name}" not in AWAITING_CALLER:
                found.append(f"{module}.{name}: exported but no other module calls it")
            defined = src / (origin.replace(".", "/") + ".py")
            leaked = returned_names(sources.get(defined, ""), name) & orm
            if leaked:
                found.append(f"{module}.{name}: returns ORM class {', '.join(sorted(leaked))}")
    return found


def comments(path: Path) -> list[str]:
    text = path.read_text()
    if path.suffix == ".sql":
        return [line for line in text.splitlines() if line.lstrip().startswith("--")]
    if path.suffix != ".py":
        return [line for line in text.splitlines() if line.lstrip().startswith("#")]
    tokens = tokenize.generate_tokens(io.StringIO(text).readline)
    found = [token.string for token in tokens if token.type == tokenize.COMMENT]
    return found + [
        repr(node.value.value)[:60]
        for node in ast.walk(ast.parse(text))
        if isinstance(node, ast.Expr)
        and isinstance(node.value, ast.Constant)
        and isinstance(node.value.value, str)
    ]


def backend_files() -> list[Path]:
    listed = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    return [BACKEND / name for name in listed if (BACKEND / name).exists()]


def required(source: str) -> list[str | None]:
    return [
        node.args[0].value
        if node.args
        and isinstance(node.args[0], ast.Constant)
        and isinstance(node.args[0].value, str)
        else None
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and node.func.attr == "require"
    ]


def test_every_required_capability_is_in_the_catalog(owner: Engine) -> None:
    with owner.connect() as db:
        catalog = set(db.execute(text("SELECT key FROM capabilities")).scalars())
    found = {
        name for path in (BACKEND / "src").rglob("*.py") for name in required(path.read_text())
    }
    assert len(found) > 3
    assert found - catalog == set()


def test_the_capability_check_reads_literals_and_flags_the_rest() -> None:
    source = "ctx.require('audit.view')\nctx.require(NAME)\nctx.require_step_up()\n"
    assert required(source) == ["audit.view", None]


def test_every_public_service_or_query_function_calls_ctx_require_first() -> None:
    modules = BACKEND / "src/titlecrm/modules"
    offenders = {
        str(path.relative_to(BACKEND)): missing
        for path in [*modules.glob("*/service.py"), *modules.glob("*/queries.py")]
        if (
            missing := missing_require(
                path.read_text(), set(exports((path.parent / "__init__.py").read_text()))
            )
        )
    }
    assert offenders == {}


def test_exports_have_outside_callers_and_return_no_orm_objects() -> None:
    assert export_problems(BACKEND / "src") == []


def test_no_comments_or_docstrings() -> None:
    scanned = [
        path for path in backend_files() if path.suffix in SCANNED or path.name in HASH_FILES
    ]
    assert len(scanned) > 10
    offenders = {
        str(path.relative_to(BACKEND)): found for path in scanned if (found := comments(path))
    }
    assert offenders == {}


def test_the_require_check_catches_a_late_or_missing_require() -> None:
    source = (
        "async def good(ctx):\n    ctx.require('orders.work')\n"
        "async def member(ctx):\n    ctx.require_member()\n"
        "async def late(ctx):\n    x = 1\n    ctx.require('orders.work')\n"
        "def missing(ctx):\n    return 1\n"
        "def _private(ctx):\n    return 1\n"
    )
    assert missing_require(source) == ["late", "missing"]


def test_the_require_check_skips_functions_other_modules_call() -> None:
    source = "def create_staff(ctx):\n    return 1\ndef hire(ctx):\n    return 1\n"
    assert missing_require(source, exported={"create_staff"}) == ["hire"]


def test_the_export_check_catches_unused_exports_and_orm_returns(tmp_path: Path) -> None:
    staff = tmp_path / "titlecrm/modules/staff"
    orders = tmp_path / "titlecrm/modules/orders"
    staff.mkdir(parents=True)
    orders.mkdir(parents=True)
    (staff / "__init__.py").write_text(
        "from titlecrm.modules.staff.service import create_staff, find_staff\n"
    )
    (staff / "service.py").write_text(
        "def create_staff(ctx) -> UUID: ...\ndef find_staff(ctx) -> Staff | None: ...\n"
    )
    (staff / "models.py").write_text("class Staff: ...\n")
    (orders / "service.py").write_text("from titlecrm.modules.staff import find_staff\n")
    assert export_problems(tmp_path) == [
        "titlecrm.modules.staff.create_staff: exported but no other module calls it",
        "titlecrm.modules.staff.find_staff: returns ORM class Staff",
    ]


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("x = 1  # why\n", ["# why"]),
        ('def f():\n    """Doc."""\n', ["'Doc.'"]),
        ("x = '# not a comment'\n", []),
    ],
)
def test_the_comment_check_reads_tokens_not_text(
    tmp_path: Path, source: str, expected: list[str]
) -> None:
    path = tmp_path / "sample.py"
    path.write_text(source)
    assert comments(path) == expected


def banned_in(path: str, source: str) -> int:
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "ruff",
            "check",
            "--select",
            "TID251",
            "--stdin-filename",
            path,
            "-",
        ],
        cwd=BACKEND,
        input=source,
        capture_output=True,
        text=True,
        check=False,
    )
    return result.stdout.count("TID251")


def deferred_names(source: str) -> list[str]:
    return [
        node.args[1].value
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.Call)
        and (
            getattr(node.func, "id", None) == "defer" or getattr(node.func, "attr", None) == "defer"
        )
        and len(node.args) > 1
        and isinstance(node.args[1], ast.Constant)
        and isinstance(node.args[1].value, str)
    ]


def test_every_deferred_job_name_is_registered() -> None:
    load("jobs")
    names = [
        name
        for path in (BACKEND / "src").rglob("*.py")
        for name in deferred_names(path.read_text())
    ]
    assert [name for name in names if name not in app.tasks] == []


def test_the_registry_check_reads_both_call_forms() -> None:
    source = (
        "await defer(ctx, 'orders.a', x=1)\nawait jobs.defer(ctx, 'notes.b')\ndefer(ctx, name)\n"
    )
    assert deferred_names(source) == ["orders.a", "notes.b"]


def test_rules_may_not_use_any_other_clock_or_entropy() -> None:
    source = (
        "import os, secrets, time, uuid\nfrom datetime import datetime\n"
        "a = datetime.today()\nb = time.time_ns()\nc = time.monotonic()\n"
        "d = time.perf_counter()\ne = uuid.uuid1()\nf = os.urandom(8)\n"
    )
    assert banned_in("src/titlecrm/modules/leave/rules.py", source) == 7


@pytest.mark.parametrize(
    ("path", "banned"),
    [
        ("src/titlecrm/modules/leave/rules.py", 3),
        ("src/titlecrm/modules/payroll/rules/tax.py", 3),
        ("src/titlecrm/modules/leave/service.py", 0),
    ],
)
def test_rules_may_not_read_the_clock_or_random(path: str, banned: int) -> None:
    source = (
        "import random\nfrom datetime import datetime\nfrom uuid import uuid7\n"
        "now = datetime.now()\n"
    )
    assert banned_in(path, source) == banned


HAND_WRITTEN_SCOPE = {
    "attendance/loading.py",
    "attendance/queries.py",
    "clients/loading.py",
    "clients/service.py",
    "leads/loading.py",
    "leads/queries.py",
    "leads/service.py",
    "leave/loading.py",
    "leave/queries.py",
    "leave/service.py",
    "loans/queries.py",
    "loans/service.py",
    "orders/loading.py",
    "orders/planning.py",
    "orders/queries.py",
    "orders/service.py",
    "orders/viewer.py",
    "payroll/queries.py",
    "petty_cash/service.py",
    "privacy/loading.py",
    "reports/builders.py",
    "reports/queries.py",
    "reports/service.py",
    "search/queries.py",
    "staff/queries.py",
    "staff/service.py",
}


def capability_tests(source: str) -> int:
    return sum(
        1
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.Compare)
        and any(isinstance(op, ast.In | ast.NotIn) for op in node.ops)
        and any(
            isinstance(side, ast.Attribute) and side.attr == "capabilities"
            for side in node.comparators
        )
    )


def scoped_names(source: str) -> list[str | None]:
    found: list[str | None] = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, ast.Call):
            continue
        name = getattr(node.func, "attr", None) or getattr(node.func, "id", None)
        if name == "scope_of" and node.args:
            first = node.args[0]
        elif (
            name in {"scoped", "covers"}
            and len(node.args) > 1
            and any(keyword.arg == "own" for keyword in node.keywords)
        ):
            first = node.args[1]
        else:
            continue
        if isinstance(first, ast.Constant) and isinstance(first.value, str):
            found.append(first.value)
        else:
            found.append(None)
    return found


def test_no_new_hand_written_scope_outside_permissions() -> None:
    modules = BACKEND / "src/titlecrm/modules"
    offenders = sorted(
        str(path.relative_to(modules))
        for path in modules.rglob("*.py")
        if path.parent.name != "permissions"
        and str(path.relative_to(modules)) not in HAND_WRITTEN_SCOPE
        and capability_tests(path.read_text())
    )
    assert offenders == []


def test_the_scope_check_finds_membership_tests_only() -> None:
    source = (
        "a = 'x' in ctx.capabilities\nb = 'y' not in self.ctx.capabilities\n"
        "c = sorted(ctx.capabilities)\nd = 'z' in ctx.withheld\n"
    )
    assert capability_tests(source) == 2


def test_every_scope_read_names_a_catalogue_permission() -> None:
    modules = BACKEND / "src/titlecrm/modules"
    found = [
        name
        for path in modules.rglob("*.py")
        if path.parent.name != "permissions"
        for name in scoped_names(path.read_text())
    ]
    assert found
    assert [name for name in found if name not in PERMISSIONS] == []


def test_the_scope_read_check_reads_all_three_forms() -> None:
    source = (
        "a = ctx.scope_of('leave.view')\nb = covers(ctx, 'people.personal', own=x)\n"
        "c = permissions.scoped(ctx, 'orders.view', own=y)\nd = ctx.scope_of(NAME)\n"
        "e = await builders.scoped(ctx, first, last, wanted)\n"
    )
    assert scoped_names(source) == ["leave.view", "people.personal", "orders.view", None]


ORDER_WRITE_FILES = ("service.py", "work.py", "charges.py")
ACTOR_CHECKS = {
    "check_work",
    "may_charge",
    "own_move",
    "not_holder",
    "work_refusal",
    "_rate",
    "_place_by_hand",
}
LEAD_CAPABILITIES = {
    "orders.create",
    "orders.edit",
    "orders.cancel",
    "orders.reopen",
    "assign.manage",
    "settings.workflow.manage",
}
NOT_ORDER_WRITES = {"stop_work_of", "lock_worker", "time_worked", "billable_charges"}


def calls_of(node: ast.AST) -> set[str]:
    return {
        getattr(call.func, "attr", None) or getattr(call.func, "id", "")
        for call in ast.walk(node)
        if isinstance(call, ast.Call)
    }


def required_names(node: ast.AST) -> set[str]:
    return {
        call.args[0].value
        for call in ast.walk(node)
        if isinstance(call, ast.Call)
        and getattr(call.func, "attr", None) == "require"
        and call.args
        and isinstance(call.args[0], ast.Constant)
        and isinstance(call.args[0].value, str)
    }


def unchecked_order_writes(source: str) -> list[str]:
    return [
        node.name
        for node in ast.parse(source).body
        if isinstance(node, ast.AsyncFunctionDef)
        and not node.name.startswith("_")
        and node.name not in NOT_ORDER_WRITES
        and not (calls_of(node) & ACTOR_CHECKS or required_names(node) & LEAD_CAPABILITIES)
    ]


def test_every_order_write_checks_the_actor_not_just_that_the_order_is_visible() -> None:
    orders = BACKEND / "src/titlecrm/modules/orders"
    found = {
        name: unchecked_order_writes((orders / name).read_text()) for name in ORDER_WRITE_FILES
    }
    assert found == {name: [] for name in ORDER_WRITE_FILES}


def test_the_order_write_check_flags_a_write_that_only_needs_to_see_the_order() -> None:
    source = (
        "async def add(ctx, order_id):\n    ctx.require('orders.view')\n"
        "    await lock_order(ctx, order_id)\n"
        "async def moved(ctx, order_id):\n    ctx.require('orders.move.own')\n"
        "    await lock_order(ctx, order_id)\n    own_move()\n"
        "async def cancel(ctx, order_id):\n    ctx.require('orders.cancel')\n"
    )
    assert unchecked_order_writes(source) == ["add"]
