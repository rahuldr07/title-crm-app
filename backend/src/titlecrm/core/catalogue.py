from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from enum import StrEnum


class PermissionScope(StrEnum):
    OWN = "own"
    DEPARTMENT = "department"
    COMPANY = "company"


class Level(StrEnum):
    VIEW = "view"
    WORK = "work"
    MANAGE = "manage"
    SETTINGS = "settings"
    SWITCH = "switch"


@dataclass(frozen=True, slots=True)
class Area:
    label: str
    sensitive: bool = False


@dataclass(frozen=True, slots=True)
class Permission:
    area: str
    label: str
    scopes: tuple[PermissionScope, ...]
    level: Level
    sensitive: bool = False
    step_up: bool = False
    passkey: bool = False
    implies: str | None = None
    added_in: date = date(2026, 11, 4)


OWN, DEPT, COMP = PermissionScope
ODC, DC, OC, CO = (OWN, DEPT, COMP), (DEPT, COMP), (OWN, COMP), (COMP,)
V, W, M, ST, SW = Level

AREAS = {
    "orders": Area("Orders"),
    "quality": Area("Quality"),
    "assignment": Area("Assignment"),
    "reports": Area("Reports"),
    "leads": Area("Leads"),
    "clients": Area("Clients"),
    "invoices": Area("Invoices", sensitive=True),
    "attendance": Area("Attendance"),
    "leave": Area("Leave"),
    "payroll": Area("Payroll", sensitive=True),
    "loans": Area("Loans", sensitive=True),
    "petty_cash": Area("Petty cash", sensitive=True),
    "hiring": Area("Hiring"),
    "people": Area("People"),
    "company": Area("Company"),
    "chat": Area("Chat"),
    "access": Area("Access and security"),
}

ROWS: tuple[tuple[str, str, str, tuple[PermissionScope, ...], Level, str], ...] = (
    ("orders.view", "orders", "See orders, stages and history", ODC, V, ""),
    ("orders.work", "orders", "Add notes, documents and findings on the current stage", ODC, W, ""),
    ("orders.move", "orders", "Move orders between statuses", ODC, W, ""),
    ("orders.charges", "orders", "Record charges paid on a stage they hold", ODC, W, ""),
    ("orders.edit", "orders", "Change an order's details", DC, M, ""),
    ("orders.cancel", "orders", "Cancel orders", DC, M, ""),
    ("orders.reopen", "orders", "Reopen sent orders", DC, M, ""),
    ("orders.create", "orders", "Take in new orders", CO, M, ""),
    ("orders.backdate", "orders", "Create an order received over a week ago", CO, M, ""),
    ("intake.view", "orders", "See the order intake inbox, its drafts and attachments", CO, V, ""),
    ("intake.manage", "orders", "Correct, dismiss and confirm intake drafts", CO, M, ""),
    ("orders.fees", "orders", "See order fees and price build-ups, and add costs", DC, SW, "S"),
    ("orders.override", "orders", "Lift a soft block on an order, with a reason", CO, SW, "S!"),
    ("orders.export", "orders", "Download the orders list", ODC, SW, "S"),
    ("orders.read_all", "orders", "See every order read-only, with no prices", CO, SW, "S"),
    ("quality.view", "quality", "See colleagues' ratings and quality statistics", DC, V, ""),
    ("quality.rate", "quality", "Rate stages", ODC, W, ""),
    ("quality.settings", "quality", "Change how QC is scored", CO, ST, ""),
    ("assign.view", "assignment", "See the assignment board, exceptions and capacity", DC, V, ""),
    ("assign.manage", "assignment", "Place and reassign work", DC, M, ""),
    ("assign.settings", "assignment", "Change assignment rules, levels and coverage", CO, ST, ""),
    ("reports.view", "reports", "See the dashboard and reports", DC, V, ""),
    ("reports.export", "reports", "Download reports", DC, SW, "S"),
    ("leads.view", "leads", "See leads, contacts and activity", ODC, V, ""),
    ("leads.manage", "leads", "Create, change, win and lose leads", ODC, W, ""),
    ("leads.value", "leads", "See and set deal values", ODC, SW, "S"),
    ("leads.export", "leads", "Download leads", ODC, SW, "S"),
    ("clients.view", "clients", "See clients and products", CO, V, ""),
    ("clients.manage", "clients", "Create and change clients, products and prefixes", CO, M, ""),
    ("clients.rates", "clients", "See client rate cards and look up prices", CO, SW, "S"),
    ("clients.rates_edit", "clients", "Change client rate cards", CO, SW, "S"),
    ("invoices.view", "invoices", "See invoices and unbilled orders", CO, V, "S"),
    ("invoices.payments", "invoices", "Record payments", CO, W, "S"),
    ("invoices.manage", "invoices", "Draft, issue, send and void invoices", CO, M, "S"),
    ("invoices.export", "invoices", "Download invoices", CO, SW, "S"),
    ("attendance.view", "attendance", "See colleagues' attendance and rosters", DC, V, ""),
    ("attendance.approve", "attendance", "Decide corrections, overtime and swaps", DC, W, ""),
    ("attendance.roster", "attendance", "Edit rosters", DC, M, ""),
    ("attendance.settings", "attendance", "Change sites, shifts and attendance rules", CO, ST, ""),
    ("leave.view", "leave", "See colleagues' leave", DC, V, ""),
    ("leave.approve", "leave", "Decide leave", DC, W, ""),
    ("leave.manage", "leave", "Adjust balances and file leave for someone else", DC, M, ""),
    ("leave.settings", "leave", "Change the leave policy and kinds", CO, ST, ""),
    ("pay.view", "payroll", "See everyone's pay and payslips", CO, V, "S"),
    ("payroll.prepare", "payroll", "Prepare pay runs and pay settings", CO, W, "S"),
    ("pay.edit", "payroll", "Set pay, pay details and tax regime", CO, W, "S!"),
    ("payroll.publish", "payroll", "Publish payslips and mark settlements paid", CO, M, "S!P"),
    ("payroll.approve", "payroll", "Approve pay runs and settlements", CO, SW, "S!P"),
    ("payroll.export", "payroll", "Download payroll and statutory files", CO, SW, "S"),
    ("loans.view", "loans", "See everyone's loans and recovery", CO, V, "S"),
    ("loans.approve", "loans", "Decide loans and pause recovery", CO, M, "S!P"),
    ("loans.settings", "loans", "Change the loan and advance policy", CO, ST, "S"),
    ("petty.view", "petty_cash", "See petty-cash boxes, ledgers and counts", OC, V, "S"),
    ("petty.record", "petty_cash", "Record vouchers and top-ups", OC, W, "S"),
    ("petty.count", "petty_cash", "Count petty-cash boxes", CO, M, "S"),
    ("petty.manage", "petty_cash", "Open, change and retire petty-cash boxes", CO, M, "S"),
    ("hiring.view", "hiring", "See openings and candidates", DC, V, ""),
    ("hiring.manage", "hiring", "Manage openings and move candidates", DC, M, ""),
    ("people.view", "people", "See staff records", DC, V, ""),
    ("people.manage", "people", "Add, change, invite and disable staff", DC, M, ""),
    ("departments.manage", "people", "Manage departments", CO, ST, ""),
    ("people.personal", "people", "See staff personal details", DC, SW, "S"),
    (
        "people.reveal_ids",
        "people",
        "Reveal PAN, Aadhaar, UAN, ESIC and bank numbers",
        CO,
        SW,
        "S!",
    ),
    ("counties.manage", "company", "Change counties, links and the link check", CO, M, ""),
    ("settings.edit", "company", "Change statuses, stage names, SLA and integrations", CO, ST, ""),
    ("company.edit", "company", "Change the company profile and holidays", CO, ST, ""),
    ("company.export", "company", "Export all company data", CO, SW, "S!P"),
    (
        "chat.use",
        "chat",
        "Read and write in their conversations and start direct messages",
        (OWN,),
        W,
        "",
    ),
    ("chat.groups.create", "chat", "Make a group", CO, M, ""),
    ("chat.announce", "chat", "Post in Announcements", CO, M, ""),
    (
        "chat.moderate",
        "chat",
        "Remove any message in a room, group or Announcements they are in, and archive a group",
        CO,
        M,
        "",
    ),
    ("roles.view", "access", "See roles and who holds them", CO, SW, "S"),
    ("roles.manage", "access", "Create and change roles, and give people roles", CO, SW, "S!P"),
    ("audit.view", "access", "Read the audit log and security alerts", CO, SW, "S"),
    ("privacy.manage", "access", "Process data requests and retention", CO, SW, "S"),
    ("security.sessions", "access", "Sign out someone else's sessions", CO, SW, "S"),
    ("security.factors", "access", "Reset someone's second factors", CO, SW, "S!P"),
    ("security.sign_in", "access", "Change the company sign-in policy", CO, SW, "S!P"),
    ("security.support", "access", "Allow platform support access", CO, SW, "S!P"),
)

AREA_VIEW = {
    area: next((key for key, of, _, _, level, _ in ROWS if of == area and level is V), None)
    for area in AREAS
}
IMPLIES = {
    "quality.rate": "orders.view",
    "roles.manage": "roles.view",
    "intake.manage": "intake.view",
}
ADDED = {
    "intake.view": date(2026, 11, 12),
    "intake.manage": date(2026, 11, 12),
    "orders.charges": date(2026, 11, 18),
    "orders.read_all": date(2026, 11, 20),
    "chat.use": date(2026, 11, 24),
    "chat.groups.create": date(2026, 11, 24),
    "chat.announce": date(2026, 11, 24),
    "chat.moderate": date(2026, 11, 24),
}


def _implied(key: str, area: str, level: Level) -> str | None:
    if key in IMPLIES:
        return IMPLIES[key]
    if level is V or area == "access":
        return None
    return AREA_VIEW[area]


PERMISSIONS = {
    key: Permission(
        area=area,
        label=label,
        scopes=scopes,
        level=level,
        sensitive="S" in flags,
        step_up="!" in flags,
        passkey="P" in flags,
        implies=_implied(key, area, level),
        added_in=ADDED.get(key, date(2026, 11, 4)),
    )
    for key, area, label, scopes, level, flags in ROWS
}

SELF: tuple[tuple[str, PermissionScope], ...] = ()
LEGACY: dict[str, tuple[tuple[str, PermissionScope], ...]] = {
    "orders.view": (("orders.view", OWN),),
    "orders.view.all": (("orders.view", COMP),),
    "orders.read_all": (("orders.read_all", COMP),),
    "orders.move.own": (("orders.move", OWN),),
    "orders.move": (("orders.move", COMP),),
    "orders.edit": (("orders.edit", COMP),),
    "orders.cancel": (("orders.cancel", COMP),),
    "orders.reopen": (("orders.reopen", COMP),),
    "orders.create": (("orders.create", COMP),),
    "orders.backdate": (("orders.backdate", COMP),),
    "intake.view": (("intake.view", COMP),),
    "intake.manage": (("intake.manage", COMP),),
    "quality.view": (("quality.view", COMP),),
    "quality.rate.own": (("quality.rate", OWN),),
    "quality.rate": (("quality.rate", COMP),),
    "quality.own": SELF,
    "assign.view": (("assign.view", COMP),),
    "assign.manage": (("assign.manage", COMP),),
    "assign.rules.manage": (("assign.settings", COMP),),
    "assign.own": SELF,
    "dashboard.view": (("reports.view", COMP),),
    "reports.view": (("reports.view", COMP),),
    "reports.export": (("reports.export", COMP),),
    "pricing": (("orders.fees", COMP), ("clients.rates", COMP), ("leads.value", COMP)),
    "leads.view": (("leads.view", COMP),),
    "leads.manage": (("leads.manage", COMP),),
    "clients.view": (("clients.view", COMP),),
    "clients.manage": (("clients.manage", COMP),),
    "rates.view": (("clients.rates", COMP),),
    "rates.manage": (("clients.rates_edit", COMP),),
    "invoices.view": (("invoices.view", COMP),),
    "invoices.manage": (("invoices.manage", COMP),),
    "payments.record": (("invoices.payments", COMP),),
    "attendance.view": (("attendance.view", DEPT),),
    "attendance.approve_corrections": (("attendance.approve", DEPT),),
    "attendance.approve_overtime": (("attendance.approve", DEPT),),
    "attendance.approve_swaps": (("attendance.approve", DEPT),),
    "attendance.manage": (("attendance.roster", COMP), ("attendance.settings", COMP)),
    "attendance.punch": SELF,
    "leave.view": (("leave.view", DEPT),),
    "leave.approve": (("leave.approve", DEPT),),
    "leave.manage": (("leave.manage", COMP), ("leave.settings", COMP)),
    "leave.request": SELF,
    "payroll.view": (("pay.view", COMP),),
    "payroll.manage": (("payroll.prepare", COMP),),
    "payroll.approve": (("payroll.approve", COMP),),
    "payroll.publish": (("payroll.publish", COMP),),
    "payslips.own": SELF,
    "people.pay.view": (("pay.view", COMP), ("people.reveal_ids", COMP)),
    "people.pay.manage": (("pay.edit", COMP),),
    "loans.view": (("loans.view", COMP),),
    "loans.approve": (("loans.approve", COMP),),
    "loans.manage": (("loans.settings", COMP),),
    "loans.request": SELF,
    "petty_cash.view": (("petty.view", COMP),),
    "petty_cash.record": (("petty.record", COMP),),
    "petty_cash.count": (("petty.count", COMP),),
    "petty_cash.manage": (("petty.manage", COMP),),
    "recruitment.view": (("hiring.view", COMP),),
    "recruitment.manage": (("hiring.manage", COMP),),
    "people.view": (("people.view", COMP),),
    "people.manage": (("people.manage", COMP),),
    "auth.accounts.invite": (("people.manage", COMP),),
    "departments.manage": (("departments.manage", COMP),),
    "departments.view": SELF,
    "counties.manage": (("counties.manage", COMP),),
    "counties.view": SELF,
    "settings.workflow.manage": (("settings.edit", COMP),),
    "settings.workflow.view": SELF,
    "company.manage": (("company.edit", COMP),),
    "company.view": SELF,
    "company.export": (("company.export", COMP),),
    "permissions.view": (("roles.view", COMP),),
    "permissions.manage": (("roles.manage", COMP),),
    "audit.view": (("audit.view", COMP),),
    "privacy.requests.manage": (("privacy.manage", COMP),),
    "privacy.request": SELF,
    "auth.sessions.revoke": (("security.sessions", COMP),),
    "auth.second_factors.reset": (("security.factors", COMP),),
    "auth.sign_in_policy.manage": (("security.sign_in", COMP),),
    "auth.support_access.manage": (("security.support", COMP),),
    "chat.use": (("chat.use", OWN),),
    "chat.groups.create": (("chat.groups.create", COMP),),
    "chat.announce": (("chat.announce", COMP),),
    "chat.moderate": (("chat.moderate", COMP),),
    "notifications.own": SELF,
    "badges.view": SELF,
    "platform.impersonate": SELF,
}

WIDTH = {scope: rank for rank, scope in enumerate(PermissionScope)}


def _widest(scopes: Iterable[PermissionScope]) -> PermissionScope:
    return max(scopes, key=WIDTH.__getitem__)


def grants_of(capabilities: Iterable[str]) -> dict[str, PermissionScope]:
    found: dict[str, list[PermissionScope]] = {}
    for old in capabilities:
        for key, scope in LEGACY.get(old, SELF):
            found.setdefault(key, []).append(scope)
            implied = PERMISSIONS[key].implies
            if implied is not None:
                fitting = [s for s in PERMISSIONS[implied].scopes if WIDTH[s] <= WIDTH[scope]]
                found.setdefault(implied, []).extend(fitting[-1:])
    return {key: _widest(scopes) for key, scopes in sorted(found.items()) if scopes}


IMPERSONATE = "platform.impersonate"
LEVEL_ORDER = (V, W, M, ST)
OWNER_GRANTS = {key: row.scopes[-1] for key, row in PERMISSIONS.items()}


def widest(scopes: Iterable[PermissionScope]) -> PermissionScope | None:
    found = list(scopes)
    return _widest(found) if found else None


CUT_BY_SCOPE = frozenset({"leads.view", "leads.manage"})


def bridges(held: PermissionScope, needed: PermissionScope) -> bool:
    return WIDTH[held] >= WIDTH[needed] or (held is DEPT and needed is COMP)


def capabilities_from(grants: Mapping[str, PermissionScope]) -> frozenset[str]:
    return frozenset(
        old
        for old, targets in LEGACY.items()
        if old != IMPERSONATE
        and all(
            key in grants and (old in CUT_BY_SCOPE or bridges(grants[key], scope))
            for key, scope in targets
        )
    )


def clip(key: str, scope: PermissionScope) -> PermissionScope | None:
    return widest(s for s in PERMISSIONS[key].scopes if WIDTH[s] <= WIDTH[scope])


def area_grants(area: str, level: Level, scope: PermissionScope) -> dict[str, PermissionScope]:
    top = LEVEL_ORDER.index(level)
    found: dict[str, PermissionScope] = {}
    for key, row in PERMISSIONS.items():
        if row.area != area or row.level is SW or LEVEL_ORDER.index(row.level) > top:
            continue
        fitting = clip(key, scope)
        if fitting is not None:
            found[key] = fitting
    return found


LEVEL_CODES = {"V": V, "W": W, "M": M, "St": ST}
SCOPE_CODES = {"O": OWN, "D": DEPT, "C": COMP}


def build(rows: str, switches: str = "") -> dict[str, PermissionScope]:
    found: dict[str, PermissionScope] = {}
    for part in rows.split():
        area, level, scope = part.split(":")
        found |= area_grants(area, LEVEL_CODES[level], SCOPE_CODES[scope])
    for part in switches.split():
        key, _, scope = part.partition(":")
        found[key] = SCOPE_CODES[scope] if scope else PERMISSIONS[key].scopes[-1]
    return dict(sorted(found.items()))


@dataclass(frozen=True, slots=True)
class Template:
    name: str
    description: str
    grants: dict[str, PermissionScope]
    version: int = 1


ACCESS = (
    "roles.view roles.manage audit.view security.sessions security.factors security.sign_in"
    " security.support privacy.manage"
)
TEMPLATES = {
    "admin": Template(
        "Admin",
        "Runs the system, holds no money",
        build(
            "orders:M:C quality:St:C assignment:St:C reports:V:C leads:W:C clients:M:C"
            " attendance:V:C leave:V:C hiring:V:C people:St:C company:St:C chat:M:C",
            f"orders.export:C reports.export:C {ACCESS}",
        ),
    ),
    "ops": Template(
        "Ops manager",
        "Runs production across departments",
        build(
            "orders:M:C quality:St:C assignment:St:C reports:V:C clients:V:C attendance:M:C"
            " leave:W:C people:V:C company:St:C chat:W:O",
            "orders.export:C reports.export:C chat.groups.create chat.announce",
        ),
    ),
    "lead": Template(
        "Team lead",
        "Runs a department and gives the work out",
        build(
            "orders:M:D quality:W:D assignment:M:D reports:V:D attendance:M:D leave:W:D"
            " hiring:V:D people:V:D chat:W:O",
            "orders.export:D orders.read_all chat.groups.create",
        ),
        version=2,
    ),
    "processor": Template(
        "Processor",
        "Works the orders assigned to them",
        build("orders:W:O quality:W:O chat:W:O", "orders.read_all"),
        version=3,
    ),
    "qc": Template(
        "QC",
        "Checks and rates stages",
        build("orders:W:O quality:W:O chat:W:O", "orders.read_all quality.view:D"),
        version=3,
    ),
    "sales": Template(
        "Sales",
        "Wins clients and keeps the leads",
        build("orders:V:C leads:W:O clients:V:C chat:W:O", "leads.value:O clients.rates"),
    ),
    "accounts": Template(
        "Accounts",
        "Invoices, payments, rates and petty cash",
        build(
            "orders:V:C reports:V:C leads:V:C clients:M:C invoices:M:C petty_cash:M:C chat:W:O",
            "orders.fees:C orders.export:C reports.export:C leads.value:C leads.export:C"
            " clients.rates clients.rates_edit invoices.export",
        ),
    ),
    "hr": Template(
        "HR",
        "People, attendance, leave and payroll",
        build(
            "attendance:St:C leave:St:C payroll:M:C loans:St:C hiring:M:C people:St:C chat:W:O",
            "payroll.export people.personal:C people.reveal_ids roles.view privacy.manage"
            " chat.groups.create chat.announce",
        ),
    ),
}
