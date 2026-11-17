import csv
import io
from datetime import datetime
from uuid import UUID

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound
from titlecrm.modules.auth import active_account_ids, active_accounts_by_email
from titlecrm.modules.clients import ClientCreate, add_client
from titlecrm.modules.leads.loading import (
    contacts_of,
    keep_own,
    lock_lead,
    present_detail,
    thresholds,
)
from titlecrm.modules.leads.models import (
    Lead,
    LeadActivity,
    LeadContact,
    LeadConversion,
    LeadSettings,
)
from titlecrm.modules.leads.schemas import (
    ActivityCreate,
    ContactIn,
    ContactOut,
    ContactUpdate,
    ImportReport,
    ImportRequest,
    ImportRowReport,
    LeadCreate,
    LeadDetail,
    LeadLose,
    LeadSettingsOut,
    LeadSettingsUpdate,
    LeadUpdate,
    LeadWin,
)
from titlecrm.modules.permissions import covers

IMPORT_ROWS = 1000
NOT_CSV = "The file is not valid CSV."
IMPORT_COLUMNS = (
    "company_name",
    "location_note",
    "status",
    "owner_email",
    "expected_value",
    "next_follow_up_on",
    "contact_name",
    "contact_email",
    "contact_phone",
    "contact_role",
    "note",
)
PRICING_NEEDED = "Setting an expected value needs the pricing permission."
COMPANY_ONLY = "This needs leads.manage for the whole company, not only your own leads."


def _require_pricing(ctx: RequestContext) -> None:
    if "pricing" not in ctx.capabilities:
        raise Forbidden("permissions.missing", PRICING_NEEDED)


def _require_company(ctx: RequestContext) -> None:
    if not covers(ctx, "leads.manage", own=False):
        raise Forbidden("leads.company_only", COMPANY_ONLY)


async def _require_owner(ctx: RequestContext, owner_id: UUID) -> None:
    if owner_id not in await active_account_ids(ctx, [owner_id]):
        raise Invalid("leads.owner_unknown", "That owner is not an active account.")


def _contact(ctx: RequestContext, lead_id: UUID, body: ContactIn) -> LeadContact:
    return LeadContact(
        tenant_id=ctx.tenant_id,
        lead_id=lead_id,
        full_name=body.full_name,
        email=body.email.lower() if body.email else None,
        phone=body.phone,
        role=body.role,
        is_main=body.is_main,
    )


def _activity(
    ctx: RequestContext, lead_id: UUID, kind: str, summary: str, occurred_at: datetime | None = None
) -> LeadActivity:
    return LeadActivity(
        tenant_id=ctx.tenant_id,
        lead_id=lead_id,
        kind=kind,
        summary=summary,
        occurred_at=occurred_at or ctx.now,
        created_by_id=ctx.user_id,
    )


async def _make_lead(ctx: RequestContext, body: LeadCreate) -> Lead:
    made = Lead(
        tenant_id=ctx.tenant_id,
        company_name=body.company_name,
        location_note=body.location_note,
        status=body.status.value,
        owner_id=body.owner_id,
        expected_value=body.expected_value,
        next_follow_up_on=body.next_follow_up_on,
        flagged=body.flagged,
        notes=body.notes,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    contacts = [_contact(ctx, made.id, c) for c in body.contacts]
    if not any(c.is_main for c in contacts):
        contacts[0].is_main = True
    ctx.db.add_all(contacts)
    ctx.db.add(_activity(ctx, made.id, "note", body.first_note))
    await ctx.db.flush()
    return made


async def create_lead(ctx: RequestContext, body: LeadCreate) -> LeadDetail:
    ctx.require("leads.manage")
    await ctx.set_command("leads.create")
    if body.expected_value is not None:
        _require_pricing(ctx)
    owner = body.owner_id
    if owner is None and not covers(ctx, "leads.manage", own=False):
        owner = ctx.user_id
    keep_own(ctx, owner)
    if owner is not None:
        await _require_owner(ctx, owner)
    made = await _make_lead(ctx, body.model_copy(update={"owner_id": owner}))
    return await present_detail(ctx, made)


async def change_lead(ctx: RequestContext, lead_id: UUID, body: LeadUpdate) -> LeadDetail:
    ctx.require("leads.manage")
    await ctx.set_command("leads.change")
    changes = body.model_dump(exclude_unset=True)
    if "expected_value" in changes:
        _require_pricing(ctx)
    if "owner_id" in changes:
        keep_own(ctx, changes["owner_id"])
    if changes.get("owner_id") is not None:
        await _require_owner(ctx, changes["owner_id"])
    found = await lock_lead(ctx, lead_id)
    if found.status == "won":
        raise Conflict("leads.already_won", "A won lead is closed; it is now a client.")
    if "status" in changes:
        status = changes["status"].value
        if found.status == "lost" and status != "lost":
            found.lost_reason = None
        found.status = status
        del changes["status"]
    for name, value in changes.items():
        setattr(found, name, value)
    if found.status in ("won", "lost"):
        found.flagged = False
    await ctx.db.flush()
    return await present_detail(ctx, found)


async def add_activity(ctx: RequestContext, lead_id: UUID, body: ActivityCreate) -> LeadDetail:
    ctx.require("leads.manage")
    await ctx.set_command("leads.log_activity")
    found = await lock_lead(ctx, lead_id)
    if body.occurred_at is not None and body.occurred_at > ctx.now:
        raise Invalid("leads.activity_in_future", "An activity cannot be dated in the future.")
    ctx.db.add(_activity(ctx, found.id, body.kind.value, body.summary, body.occurred_at))
    if found.status == "new":
        found.status = "contacted"
    await ctx.db.flush()
    return await present_detail(ctx, found)


async def add_contact(ctx: RequestContext, lead_id: UUID, body: ContactIn) -> ContactOut:
    ctx.require("leads.manage")
    await ctx.set_command("leads.add_contact")
    found = await lock_lead(ctx, lead_id)
    if body.is_main:
        await _clear_main(ctx, found.id)
    made = _contact(ctx, found.id, body)
    ctx.db.add(made)
    await ctx.db.flush()
    return ContactOut.model_validate(made)


async def _clear_main(ctx: RequestContext, lead_id: UUID) -> None:
    rows = await ctx.db.scalars(
        select(LeadContact).where(
            LeadContact.lead_id == lead_id,
            LeadContact.is_main.is_(True),
            LeadContact.removed_at.is_(None),
        )
    )
    for row in rows:
        row.is_main = False
    await ctx.db.flush()


async def _contact_of(ctx: RequestContext, lead_id: UUID, contact_id: UUID) -> LeadContact:
    found = await ctx.db.scalar(
        select(LeadContact).where(
            LeadContact.id == contact_id,
            LeadContact.lead_id == lead_id,
            LeadContact.removed_at.is_(None),
        )
    )
    if found is None:
        raise NotFound("leads.contact_not_found", "There is no such contact on this lead.")
    return found


async def change_contact(
    ctx: RequestContext, lead_id: UUID, contact_id: UUID, body: ContactUpdate
) -> ContactOut:
    ctx.require("leads.manage")
    await ctx.set_command("leads.change_contact")
    await lock_lead(ctx, lead_id)
    found = await _contact_of(ctx, lead_id, contact_id)
    changes = body.model_dump(exclude_unset=True)
    if changes.get("is_main"):
        await _clear_main(ctx, lead_id)
    if changes.get("email"):
        changes["email"] = changes["email"].lower()
    for name, value in changes.items():
        setattr(found, name, value)
    if not (found.full_name or found.email):
        raise Invalid("leads.contact_unreachable", "A contact needs a name or an email.")
    await ctx.db.flush()
    return ContactOut.model_validate(found)


async def remove_contact(ctx: RequestContext, lead_id: UUID, contact_id: UUID) -> None:
    ctx.require("leads.manage")
    await ctx.set_command("leads.remove_contact")
    await lock_lead(ctx, lead_id)
    found = await _contact_of(ctx, lead_id, contact_id)
    others = await ctx.db.scalar(
        select(func.count()).where(
            LeadContact.lead_id == lead_id,
            LeadContact.removed_at.is_(None),
            LeadContact.id != contact_id,
        )
    )
    if not others:
        raise Conflict("leads.last_contact", "A lead keeps at least one contact.")
    found.removed_at = ctx.now
    was_main = found.is_main
    found.is_main = False
    await ctx.db.flush()
    if was_main:
        first = await ctx.db.scalar(
            select(LeadContact)
            .where(LeadContact.lead_id == lead_id, LeadContact.removed_at.is_(None))
            .order_by(LeadContact.created_at, LeadContact.id)
            .limit(1)
        )
        if first is not None:
            first.is_main = True
            await ctx.db.flush()


async def win_lead(ctx: RequestContext, lead_id: UUID, body: LeadWin) -> LeadDetail:
    ctx.require("leads.manage")
    ctx.require("clients.manage")
    await ctx.set_command("leads.win")
    found = await lock_lead(ctx, lead_id)
    if found.status == "won":
        raise Conflict("leads.already_won", f"{found.company_name} has already become a client.")
    if found.status == "lost":
        raise Conflict("leads.lost", "A lost lead must be reopened before it can be won.")
    contacts = (await contacts_of(ctx, [found.id])).get(found.id, [])
    main = contacts[0] if contacts else None
    client = await add_client(
        ctx,
        ClientCreate(
            code=body.client_code,
            name=body.client_name or found.company_name,
            timezone=body.timezone,
            billing_email=body.billing_email or (main.email if main else None),
            phone=main.phone if main else None,
            deal_value=found.expected_value if "pricing" in ctx.capabilities else None,
        ),
    )
    linked = await ctx.db.scalar(
        insert(LeadConversion)
        .values(tenant_id=ctx.tenant_id, lead_id=found.id, client_id=client.id)
        .on_conflict_do_nothing(index_elements=["tenant_id", "lead_id"])
        .returning(LeadConversion.id)
    )
    if linked is None:
        raise Conflict("leads.already_won", f"{found.company_name} has already become a client.")
    found.status = "won"
    found.won_at = ctx.now
    found.flagged = False
    ctx.db.add(_activity(ctx, found.id, "note", f"Won. Client {client.code} created."))
    await ctx.db.flush()
    return await present_detail(ctx, found)


async def lose_lead(ctx: RequestContext, lead_id: UUID, body: LeadLose) -> LeadDetail:
    ctx.require("leads.manage")
    await ctx.set_command("leads.lose")
    found = await lock_lead(ctx, lead_id)
    if found.status == "won":
        raise Conflict("leads.already_won", "A won lead is closed; it is now a client.")
    found.status = "lost"
    found.lost_reason = body.reason
    found.flagged = False
    ctx.db.add(_activity(ctx, found.id, "note", f"Lost: {body.reason}"))
    await ctx.db.flush()
    return await present_detail(ctx, found)


async def change_settings(ctx: RequestContext, body: LeadSettingsUpdate) -> LeadSettingsOut:
    ctx.require("leads.manage")
    await ctx.set_command("leads.change_settings")
    _require_company(ctx)
    await ctx.db.execute(
        insert(LeadSettings)
        .values(tenant_id=ctx.tenant_id, **body.model_dump())
        .on_conflict_do_update(index_elements=["tenant_id"], set_=body.model_dump())
    )
    limits = await thresholds(ctx)
    return LeadSettingsOut(stale_warn_days=limits.warn_days, stale_bad_days=limits.bad_days)


LEAD_FORM = TypeAdapter(LeadCreate)


def _describe(error: ValidationError) -> list[str]:
    return [
        f"{'.'.join(str(p) for p in e['loc']) or 'row'}: {e['msg'].removeprefix('Value error, ')}"
        for e in error.errors()
    ]


def _read_import(text: str) -> list[dict[str, str | None]]:
    try:
        reader = csv.DictReader(io.StringIO(text))
        header = [h.strip().lower() for h in reader.fieldnames or []]
        missing = [c for c in ("company_name", "note") if c not in header]
        if missing:
            raise Invalid(
                "leads.import_header",
                f"The first row must name the columns, including {', '.join(missing)}.",
            )
        reader.fieldnames = header
        rows = list(reader)
    except csv.Error as error:
        raise Invalid("leads.import_invalid", NOT_CSV) from error
    if len(rows) > IMPORT_ROWS:
        raise Invalid("leads.import_too_long", f"Import at most {IMPORT_ROWS} rows at a time.")
    return rows


async def import_leads(ctx: RequestContext, body: ImportRequest) -> ImportReport:
    ctx.require("leads.manage")
    await ctx.set_command("leads.import")
    _require_company(ctx)
    rows = _read_import(body.csv)
    cells = [
        {k: (v or "").strip() for k, v in row.items() if k in IMPORT_COLUMNS and isinstance(v, str)}
        for row in rows
    ]
    emails = {c["owner_email"] for c in cells if c.get("owner_email")}
    owners = await active_accounts_by_email(ctx, emails) if emails else dict[str, UUID]()
    names = {c["company_name"].lower() for c in cells if c.get("company_name")}
    held = {
        name.lower()
        for name in await ctx.db.scalars(
            select(Lead.company_name).where(func.lower(Lead.company_name).in_(names))
        )
    }
    pricing = "pricing" in ctx.capabilities
    problems: list[ImportRowReport] = []
    made: list[LeadCreate] = []
    seen: set[str] = set()
    for number, cell in enumerate(cells, start=2):
        errors: list[str] = []
        name = cell.get("company_name") or None
        if name and name.lower() in held:
            errors.append("company_name: a lead with that name already exists")
        if name and name.lower() in seen:
            errors.append("company_name: repeated earlier in this file")
        owner_email = cell.get("owner_email", "").lower()
        owner = owners.get(owner_email) if owner_email else None
        if owner_email and owner is None:
            errors.append("owner_email: no active account has that email")
        if cell.get("expected_value") and not pricing:
            errors.append("expected_value: needs the pricing permission")
        try:
            form = LEAD_FORM.validate_python(
                {
                    "company_name": cell.get("company_name", ""),
                    "location_note": cell.get("location_note") or None,
                    "status": cell.get("status") or "new",
                    "owner_id": owner,
                    "expected_value": cell.get("expected_value") or None,
                    "next_follow_up_on": cell.get("next_follow_up_on") or None,
                    "first_note": cell.get("note", ""),
                    "contacts": [
                        {
                            "full_name": cell.get("contact_name") or None,
                            "email": cell.get("contact_email") or None,
                            "phone": cell.get("contact_phone") or None,
                            "role": cell.get("contact_role") or None,
                            "is_main": True,
                        }
                    ],
                },
                strict=False,
            )
        except ValidationError as error:
            errors += _describe(error)
            form = None
        if errors or form is None:
            problems.append(ImportRowReport(row=number, company_name=name, errors=errors))
            continue
        seen.add(form.company_name.lower())
        made.append(form)
    if not body.dry_run:
        if problems:
            raise Conflict(
                "leads.import_has_problems",
                "Some rows have problems; run a dry run, fix them and import again.",
            )
        for form in made:
            await _make_lead(ctx, form)
    return ImportReport(
        dry_run=body.dry_run,
        rows=len(cells),
        valid=len(made),
        created=0 if body.dry_run else len(made),
        problems=problems,
    )
