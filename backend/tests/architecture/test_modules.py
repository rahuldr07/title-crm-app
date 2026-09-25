from collections.abc import Iterable
from pathlib import Path

import grimp

from tests.architecture.dependencies import GROUPS, MAY_IMPORT, SYNCHRONOUS, USES

MODULES = Path(__file__).parents[2] / "src/titlecrm/modules"
PREFIX = "titlecrm.modules."


def owner(name: str) -> str | None:
    return name.removeprefix(PREFIX).split(".")[0] if name.startswith(PREFIX) else None


def violations(imports: Iterable[tuple[str, str]], present: set[str]) -> list[str]:
    found: list[str] = [
        f"{name}: not declared in dependencies.py" for name in present - GROUPS.keys()
    ]
    edges: set[tuple[str, str]] = set()
    for importer, imported in imports:
        source = owner(importer)
        if source is None:
            continue
        if imported.startswith("titlecrm.infrastructure"):
            if (
                GROUPS.get(source) != "outbound"
                and importer.split(".")[-1] != "jobs"
                and (importer, imported) not in SYNCHRONOUS
            ):
                found.append(f"{importer} -> {imported}: infrastructure only from jobs.py")
            continue
        target = owner(imported)
        if target is None or target == source:
            continue
        edges.add((source, target))
        own, other = GROUPS.get(source), GROUPS.get(target)
        allowed = other in MAY_IMPORT.get(own or "", set()) or target in USES.get(source, set())
        if not allowed:
            found.append(f"{importer} -> {imported}: {own} may not import {other}")
        via_models = own == "reports" and imported == f"{PREFIX}{target}.models"
        if imported != f"{PREFIX}{target}" and not via_models:
            found.append(f"{importer} -> {imported}: reach {target} through its __init__.py")
    for source, targets in USES.items():
        for target in targets:
            if {source, target} <= present and (source, target) not in edges:
                found.append(f"{source} -> {target}: declared in dependencies.py but unused")
    return found + cycles(edges)


def cycles(edges: set[tuple[str, str]]) -> list[str]:
    graph: dict[str, set[str]] = {}
    for source, target in edges:
        graph.setdefault(source, set()).add(target)
    found: list[str] = []
    done: set[str] = set()

    def visit(node: str, path: list[str]) -> None:
        if node in path:
            found.append("cycle: " + " -> ".join([*path[path.index(node) :], node]))
            return
        if node in done:
            return
        for target in sorted(graph.get(node, ())):
            visit(target, [*path, node])
        done.add(node)

    for node in sorted(graph):
        visit(node, [])
    return found


def test_modules_follow_their_groups_and_declared_edges() -> None:
    graph = grimp.build_graph("titlecrm")
    imports = [
        (importer, imported)
        for importer in graph.modules
        for imported in graph.find_modules_directly_imported_by(importer)
    ]
    present = {path.name for path in MODULES.iterdir() if (path / "__init__.py").exists()}
    assert violations(imports, present) == []


def test_declared_edges_run_between_business_modules() -> None:
    for source, targets in USES.items():
        assert {GROUPS[source], *(GROUPS[target] for target in targets)} == {"business"}


def test_the_check_catches_each_kind_of_violation() -> None:
    orders, staff = f"{PREFIX}orders", f"{PREFIX}staff"
    found = violations(
        [
            (f"{staff}.service", f"{orders}"),
            (f"{orders}.service", f"{staff}.models"),
            (f"{orders}.service", "titlecrm.infrastructure.email"),
            (f"{PREFIX}leads.service", f"{PREFIX}sla"),
            (f"{PREFIX}sla.service", f"{PREFIX}leads"),
            (f"{PREFIX}reports.queries", f"{orders}.models"),
            (f"{PREFIX}notifications.jobs", f"{orders}"),
            (f"{orders}.jobs", "titlecrm.infrastructure.email"),
        ],
        {"orders", "staff", "sla", "leads", "reports", "notifications", "widgets"},
    )
    assert sorted(found) == sorted(
        [
            "widgets: not declared in dependencies.py",
            f"{staff}.service -> {orders}: master may not import business",
            f"{orders}.service -> {staff}.models: reach staff through its __init__.py",
            f"{orders}.service -> titlecrm.infrastructure.email: infrastructure only from jobs.py",
            f"{PREFIX}leads.service -> {PREFIX}sla: business may not import business",
            f"{PREFIX}sla.service -> {PREFIX}leads: business may not import business",
            "orders -> sla: declared in dependencies.py but unused",
            "cycle: leads -> sla -> leads",
            "cycle: orders -> staff -> orders",
        ]
    )


def test_only_auth_passwords_may_call_the_breach_client() -> None:
    pwned = "titlecrm.infrastructure.pwned"
    found = violations(
        [
            (f"{PREFIX}auth.passwords", pwned),
            (f"{PREFIX}auth.links", pwned),
            (f"{PREFIX}auth.router", "titlecrm.infrastructure.email"),
        ],
        {"auth"},
    )
    assert found == [
        f"{PREFIX}auth.links -> {pwned}: infrastructure only from jobs.py",
        f"{PREFIX}auth.router -> titlecrm.infrastructure.email: infrastructure only from jobs.py",
    ]
