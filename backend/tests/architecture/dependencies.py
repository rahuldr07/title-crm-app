GROUPS = {
    "tenants": "foundation",
    "auth": "foundation",
    "permissions": "foundation",
    "audit": "foundation",
    "appearance": "foundation",
    "company": "master",
    "staff": "master",
    "clients": "master",
    "counties": "master",
    "attendance": "business",
    "leave": "business",
    "loans": "business",
    "petty_cash": "business",
    "recruitment": "business",
    "payroll": "business",
    "sla": "business",
    "assignment": "business",
    "orders": "business",
    "intake": "business",
    "leads": "business",
    "invoices": "business",
    "privacy": "business",
    "chat": "business",
    "notifications": "outbound",
    "integrations": "outbound",
    "reports": "reports",
    "search": "reports",
}

MAY_IMPORT = {
    "foundation": set(),
    "master": {"foundation"},
    "business": {"master", "foundation"},
    "outbound": {"foundation", "master", "business", "outbound"},
    "reports": {"foundation", "master", "business", "outbound"},
}

USES = {
    "leave": {"attendance"},
    "payroll": {"attendance", "leave", "loans"},
    "assignment": {"leave"},
    "orders": {"sla", "assignment", "attendance", "leave"},
    "intake": {"orders"},
    "invoices": {"orders"},
    "privacy": {"attendance", "chat", "orders"},
    "chat": {"attendance", "leave", "orders"},
}

SYNCHRONOUS = {("titlecrm.modules.auth.passwords", "titlecrm.infrastructure.pwned")}
