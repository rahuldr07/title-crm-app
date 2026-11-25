from collections import Counter

from sqlalchemy import Engine, text

from tests.permissions.conftest import ADMIN, LEAD, STAFF
from titlecrm.core.catalogue import (
    AREAS,
    IMPERSONATE,
    LEGACY,
    OWNER_GRANTS,
    PERMISSIONS,
    TEMPLATES,
    Level,
    PermissionScope,
    capabilities_from,
    grants_of,
)

OWN, DEPARTMENT, COMPANY = PermissionScope
LEVELS = {
    "orders": {
        Level.VIEW: {"orders.view", "intake.view"},
        Level.WORK: {"orders.work", "orders.move", "orders.charges"},
        Level.MANAGE: {
            "orders.edit",
            "orders.cancel",
            "orders.reopen",
            "orders.create",
            "orders.backdate",
            "intake.manage",
        },
        Level.SWITCH: {"orders.fees", "orders.override", "orders.export", "orders.read_all"},
    },
    "quality": {
        Level.VIEW: {"quality.view"},
        Level.WORK: {"quality.rate"},
        Level.SETTINGS: {"quality.settings"},
    },
    "assignment": {
        Level.VIEW: {"assign.view"},
        Level.MANAGE: {"assign.manage"},
        Level.SETTINGS: {"assign.settings"},
    },
    "reports": {Level.VIEW: {"reports.view"}, Level.SWITCH: {"reports.export"}},
    "leads": {
        Level.VIEW: {"leads.view"},
        Level.WORK: {"leads.manage"},
        Level.SWITCH: {"leads.value", "leads.export"},
    },
    "clients": {
        Level.VIEW: {"clients.view"},
        Level.MANAGE: {"clients.manage"},
        Level.SWITCH: {"clients.rates", "clients.rates_edit"},
    },
    "invoices": {
        Level.VIEW: {"invoices.view"},
        Level.WORK: {"invoices.payments"},
        Level.MANAGE: {"invoices.manage"},
        Level.SWITCH: {"invoices.export"},
    },
    "attendance": {
        Level.VIEW: {"attendance.view"},
        Level.WORK: {"attendance.approve"},
        Level.MANAGE: {"attendance.roster"},
        Level.SETTINGS: {"attendance.settings"},
    },
    "leave": {
        Level.VIEW: {"leave.view"},
        Level.WORK: {"leave.approve"},
        Level.MANAGE: {"leave.manage"},
        Level.SETTINGS: {"leave.settings"},
    },
    "payroll": {
        Level.VIEW: {"pay.view"},
        Level.WORK: {"payroll.prepare", "pay.edit"},
        Level.MANAGE: {"payroll.publish"},
        Level.SWITCH: {"payroll.approve", "payroll.export"},
    },
    "loans": {
        Level.VIEW: {"loans.view"},
        Level.MANAGE: {"loans.approve"},
        Level.SETTINGS: {"loans.settings"},
    },
    "petty_cash": {
        Level.VIEW: {"petty.view"},
        Level.WORK: {"petty.record"},
        Level.MANAGE: {"petty.count", "petty.manage"},
    },
    "hiring": {Level.VIEW: {"hiring.view"}, Level.MANAGE: {"hiring.manage"}},
    "people": {
        Level.VIEW: {"people.view"},
        Level.MANAGE: {"people.manage"},
        Level.SETTINGS: {"departments.manage"},
        Level.SWITCH: {"people.personal", "people.reveal_ids"},
    },
    "company": {
        Level.MANAGE: {"counties.manage"},
        Level.SETTINGS: {"settings.edit", "company.edit"},
        Level.SWITCH: {"company.export"},
    },
    "chat": {
        Level.WORK: {"chat.use"},
        Level.MANAGE: {"chat.groups.create", "chat.announce", "chat.moderate"},
    },
    "access": {
        Level.SWITCH: {
            "roles.view",
            "roles.manage",
            "audit.view",
            "privacy.manage",
            "security.sessions",
            "security.factors",
            "security.sign_in",
            "security.support",
        }
    },
}
SENSITIVE_AREAS = {"invoices", "payroll", "loans", "petty_cash"}
PASSKEY = {
    "payroll.publish",
    "payroll.approve",
    "loans.approve",
    "company.export",
    "roles.manage",
    "security.factors",
    "security.sign_in",
    "security.support",
}
STEP_UP = PASSKEY | {"orders.override", "pay.edit", "people.reveal_ids"}
COMPANY_ONLY_DEPARTMENT_FREE = {"petty.view", "petty.record"}


def test_the_catalogue_holds_the_79_permissions_by_area_and_level() -> None:
    found: dict[str, dict[Level, set[str]]] = {}
    for key, permission in PERMISSIONS.items():
        found.setdefault(permission.area, {}).setdefault(permission.level, set()).add(key)
    assert len(PERMISSIONS) == 79
    assert found == LEVELS
    assert list(AREAS) == list(LEVELS)


def test_sensitive_permissions_are_the_switches_and_the_sensitive_areas() -> None:
    sensitive = {key for key, permission in PERMISSIONS.items() if permission.sensitive}
    switches = {key for key, permission in PERMISSIONS.items() if permission.level is Level.SWITCH}
    in_areas = {
        key for key, permission in PERMISSIONS.items() if permission.area in SENSITIVE_AREAS
    }
    assert sensitive == switches | in_areas
    assert {key for key, area in AREAS.items() if area.sensitive} == SENSITIVE_AREAS


def test_step_up_and_passkey_follow_the_plan() -> None:
    assert {key for key, permission in PERMISSIONS.items() if permission.passkey} == PASSKEY
    assert {key for key, permission in PERMISSIONS.items() if permission.step_up} == STEP_UP


def test_each_permission_offers_its_scopes_narrowest_first() -> None:
    for permission in PERMISSIONS.values():
        assert permission.scopes
        assert list(permission.scopes) == sorted(permission.scopes, key=list(PermissionScope).index)
        assert permission.label[0].isupper()
    offered = Counter(permission.scopes for permission in PERMISSIONS.values())
    assert offered[(OWN, DEPARTMENT, COMPANY)] == 10
    assert {key for key, p in PERMISSIONS.items() if p.scopes == (OWN, COMPANY)} == (
        COMPANY_ONLY_DEPARTMENT_FREE
    )


def test_an_action_implies_a_view_that_can_be_held_at_its_scopes() -> None:
    for key, permission in PERMISSIONS.items():
        if permission.implies is None:
            continue
        view = PERMISSIONS[permission.implies]
        assert view.level is Level.VIEW or permission.implies == "roles.view", key
        assert set(permission.scopes) <= set(view.scopes), key
    assert PERMISSIONS["quality.rate"].implies == "orders.view"
    assert PERMISSIONS["orders.move"].implies == "orders.view"
    assert PERMISSIONS["roles.manage"].implies == "roles.view"
    assert PERMISSIONS["counties.manage"].implies is None


def test_every_old_key_maps_onto_catalogue_permissions_at_an_allowed_scope() -> None:
    for old, targets in LEGACY.items():
        for key, scope in targets:
            assert scope in PERMISSIONS[key].scopes, (old, key, scope)
    assert LEGACY["orders.view"] == (("orders.view", OWN),)
    assert LEGACY["orders.view.all"] == (("orders.view", COMPANY),)
    assert LEGACY["pricing"] == (
        ("orders.fees", COMPANY),
        ("clients.rates", COMPANY),
        ("leads.value", COMPANY),
    )
    assert LEGACY["attendance.punch"] == ()


def test_the_old_keys_are_exactly_the_capabilities_table(owner: Engine) -> None:
    with owner.connect() as db:
        catalog = set(db.execute(text("SELECT key FROM capabilities")).scalars())
    assert set(LEGACY) == catalog


def test_a_staff_account_holds_its_own_orders_only() -> None:
    grants = grants_of(STAFF)
    assert grants == {
        "orders.view": OWN,
        "orders.move": OWN,
        "quality.rate": OWN,
    }


def test_a_lead_sees_every_order_and_decides_for_their_departments() -> None:
    grants = grants_of(LEAD)
    assert grants["orders.view"] is COMPANY
    assert grants["orders.move"] is COMPANY
    assert grants["leave.approve"] is DEPARTMENT
    assert grants["leave.view"] is DEPARTMENT
    assert grants["attendance.approve"] is DEPARTMENT
    assert "pay.view" not in grants


def test_an_admin_holds_company_wide_grants_and_the_split_money_permissions() -> None:
    grants = grants_of(ADMIN)
    assert grants["leave.view"] is COMPANY
    assert grants["attendance.view"] is COMPANY
    for key in ("orders.fees", "clients.rates", "leads.value", "pay.view", "people.reveal_ids"):
        assert grants[key] is COMPANY, key
    assert set(grants) <= set(PERMISSIONS)


def test_the_widest_scope_wins_and_unknown_keys_give_nothing() -> None:
    assert grants_of({"orders.view", "orders.view.all"}) == {"orders.view": COMPANY}
    assert grants_of({"no.such.key"}) == {}


SELF_ONLY = {old for old, targets in LEGACY.items() if not targets}


def test_the_reverse_map_needs_every_target_and_lets_department_stand_for_company() -> None:
    assert capabilities_from({"orders.view": DEPARTMENT}) >= {"orders.view", "orders.view.all"}
    assert "orders.view.all" not in capabilities_from({"orders.view": OWN})
    assert "people.pay.view" not in capabilities_from({"pay.view": COMPANY})
    assert "people.pay.view" in capabilities_from(
        {"pay.view": COMPANY, "people.reveal_ids": COMPANY}
    )
    assert capabilities_from({}) == SELF_ONLY - {IMPERSONATE}


def test_the_owner_maps_to_every_old_key_but_support_access() -> None:
    assert capabilities_from(OWNER_GRANTS) == set(LEGACY) - {IMPERSONATE}


def test_todays_roles_keep_their_old_keys_through_the_round_trip() -> None:
    for old in (STAFF, LEAD, ADMIN):
        assert capabilities_from(grants_of(old)) >= old


def test_the_built_in_templates_keep_what_lead_and_staff_hold_but_the_approved_shrinks() -> None:
    lead = capabilities_from(TEMPLATES["lead"].grants)
    assert LEAD - lead == {"reports.export"}
    assert lead - LEAD == {
        "chat.use",
        "chat.groups.create",
        "orders.read_all",
        "orders.cancel",
        "orders.reopen",
        "quality.view",
        "recruitment.view",
        "company.view",
        "counties.view",
        "settings.workflow.view",
    }
    staff = capabilities_from(TEMPLATES["processor"].grants)
    assert staff - STAFF == {
        "chat.use",
        "orders.read_all",
        "company.view",
        "counties.view",
        "departments.view",
        "settings.workflow.view",
    }
    assert staff >= STAFF


def test_templates_use_offered_scopes_and_only_hr_sees_pay() -> None:
    for template in TEMPLATES.values():
        for key, scope in template.grants.items():
            assert scope in PERMISSIONS[key].scopes, (template.name, key)
    assert [key for key, row in TEMPLATES.items() if "pay.view" in row.grants] == ["hr"]
    assert "people.personal" not in TEMPLATES["lead"].grants
    assert {"orders.override", "payroll.approve", "company.export"}.isdisjoint(
        {key for row in TEMPLATES.values() for key in row.grants}
    )


def test_an_area_row_leaves_out_what_its_scope_cannot_offer() -> None:
    assert "orders.create" not in TEMPLATES["lead"].grants
    assert TEMPLATES["lead"].grants["orders.edit"] is DEPARTMENT
    assert TEMPLATES["processor"].grants == {
        "chat.use": OWN,
        "orders.charges": OWN,
        "orders.move": OWN,
        "orders.read_all": COMPANY,
        "orders.view": OWN,
        "orders.work": OWN,
        "quality.rate": OWN,
    }


def test_the_database_catalogue_and_templates_match_the_code(owner: Engine) -> None:
    with owner.connect() as db:
        stored = {
            row.key: (row.area, row.level, row.sensitive, row.needs_passkey, row.added_in)
            for row in db.execute(text("SELECT * FROM permission_catalogue"))
        }
        scopes = db.execute(text("SELECT permission, scope FROM permission_scopes")).all()
        templates = {
            row.key: (row.version, row.name, row.grants)
            for row in db.execute(text("SELECT * FROM role_templates"))
        }
    assert stored == {
        key: (row.area, row.level.value, row.sensitive, row.passkey, row.added_in)
        for key, row in PERMISSIONS.items()
    }
    assert Counter(scopes) == Counter(
        (key, scope.value) for key, row in PERMISSIONS.items() for scope in row.scopes
    )
    assert templates == {
        key: (row.version, row.name, {k: v.value for k, v in row.grants.items()})
        for key, row in TEMPLATES.items()
    }
