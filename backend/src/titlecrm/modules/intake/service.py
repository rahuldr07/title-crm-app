import re
import secrets
from dataclasses import asdict
from uuid import UUID

from pydantic import BaseModel, ValidationError
from sqlalchemy import exists, func, select, update

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound
from titlecrm.core.inbound import handled
from titlecrm.core.jobs import defer
from titlecrm.modules.clients import automatic_clients, require_references
from titlecrm.modules.company import intake_paused, pause_intake
from titlecrm.modules.counties import county_exists
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.history import Result, Step, note
from titlecrm.modules.intake.learning import KINDS, learn
from titlecrm.modules.intake.loading import (
    CLAUDE,
    OPEN,
    READ,
    address_out,
    alike,
    find_draft,
    instructions_of,
    judge,
    likeness,
    present_one,
    recheck,
    require_open,
    revision,
    shadow_values,
    still_reading,
)
from titlecrm.modules.intake.models import (
    DraftStatus,
    IntakeAddress,
    IntakeAttachment,
    IntakeDraft,
    IntakeEvent,
    IntakeMessage,
    MessageStatus,
)
from titlecrm.modules.intake.reading import read_email_note, reread
from titlecrm.modules.intake.receiving import FETCH
from titlecrm.modules.intake.schemas import (
    AddressOut,
    AutomaticChange,
    DraftApply,
    DraftChange,
    DraftConfirm,
    DraftDetail,
    DraftDismiss,
)
from titlecrm.modules.orders import (
    OrderChange,
    OrderCreate,
    OrderDetail,
    create_order,
    order_facts,
    revise_order,
)
from titlecrm.modules.permissions import covers
from titlecrm.modules.tenants import current_workspace

AUTOMATIC_CAPABILITIES = frozenset({"intake.manage", "orders.create"})
CANNOT_RETRY = "This mail could not be read; ask the client to send it again."
UNRETRYABLE = ("too_large", "unreadable")
ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
SUFFIX_LENGTH = 12
SLUG_LENGTH = 40
INCOMPLETE = "The draft is not complete enough to become an order; each field names what it needs."
CANNOT_LEAVE = "An order cannot be made without this, so it cannot be left for the searcher."
TO_CHECK = "Some details still need checking before this becomes an order."
CANNOT_CONFIRM = "Only a detail that was read can be confirmed; choose or type this one."
CONFIRMABLE = frozenset({"read", "unsure", "unreadable"})
STILL_READING = "Still reading the form\u2026"
NOTHING_TO_APPLY = (
    "Only an open draft that matches an order, with a detail the order can take, can update it."
)
UNFIT = "Some changed details do not fit the order; each field names what to fix."
REVISABLE = (
    "client_file_number",
    "property_street",
    "property_city",
    "property_state",
    "property_zip",
    "parcel_number",
    "instructions",
    "buyers",
    "sellers",
)
DUPLICATE = (
    "Order {number} is open for this client with the same file number or address. Confirm to"
    " create another."
)


async def _active(ctx: RequestContext, *, lock: bool = False) -> IntakeAddress | None:
    query = select(IntakeAddress).where(IntakeAddress.active)
    return await ctx.db.scalar(query.with_for_update() if lock else query)


async def _issue(ctx: RequestContext) -> IntakeAddress:
    slug = (await current_workspace(ctx)).slug.lower()
    stem = re.sub(r"[^a-z0-9]+", "-", slug).strip("-")[:SLUG_LENGTH].strip("-") or "company"
    suffix = "".join(secrets.choice(ALPHABET) for _ in range(SUFFIX_LENGTH))
    made = IntakeAddress(tenant_id=ctx.tenant_id, local_part=f"{stem}-{suffix}", active=True)
    ctx.db.add(made)
    await ctx.db.flush()
    return made


async def _hold_addresses(ctx: RequestContext) -> None:
    key = func.hashtextextended(f"intake-address:{ctx.tenant_id}", 0)
    await ctx.db.execute(select(func.pg_advisory_xact_lock(key)))


async def _ensure_address(ctx: RequestContext) -> IntakeAddress:
    await _hold_addresses(ctx)
    return await _active(ctx) or await _issue(ctx)


async def address(ctx: RequestContext) -> AddressOut:
    ctx.require("intake.view")
    found = await _active(ctx)
    if found is None and covers(ctx, "intake.manage", own=False):
        await ctx.set_command("intake.issue_address")
        found = await _ensure_address(ctx)
    return address_out(ctx, found, await intake_paused(ctx))


async def rotate_address(ctx: RequestContext) -> AddressOut:
    ctx.require("intake.manage")
    await ctx.set_command("intake.rotate_address")
    await _hold_addresses(ctx)
    held = await _active(ctx, lock=True)
    if held is not None:
        held.active = False
        held.rotated_at = ctx.now
        await ctx.db.flush()
    return address_out(ctx, await _issue(ctx), await intake_paused(ctx))


async def _message(ctx: RequestContext, draft: IntakeDraft) -> IntakeMessage:
    return await ctx.db.get_one(IntakeMessage, draft.message_id)


async def _lock_both(ctx: RequestContext, draft_id: UUID) -> tuple[IntakeDraft, IntakeMessage]:
    message_id = await ctx.db.scalar(
        select(IntakeDraft.message_id).where(IntakeDraft.id == draft_id)
    )
    if message_id is not None:
        await ctx.db.get(IntakeMessage, message_id, with_for_update=True)
    draft = await find_draft(ctx, draft_id, lock=True)
    return draft, await _message(ctx, draft)


async def change_draft(ctx: RequestContext, draft_id: UUID, body: DraftChange) -> DraftDetail:
    ctx.require("intake.manage")
    await ctx.set_command("intake.change_draft")
    draft = await find_draft(ctx, draft_id, lock=True)
    require_open(draft)
    sent = {
        name: getattr(body, name)
        for name in body.model_fields_set - {"confirm", "leave_for_searcher"}
    }
    left = [name for name in body.leave_for_searcher if name in rules.REQUIRED]
    if left:
        raise Invalid(
            "intake.cannot_leave",
            CANNOT_LEAVE,
            fields=dict.fromkeys(left, "Needed for an order."),
        )
    if "tier" in sent and sent["tier"] is None:
        raise Invalid(
            "intake.tier_needed", "A draft always has a tier.", fields={"tier": "Needed."}
        )
    await require_references(ctx, sent.get("client_id"), sent.get("product_id"))
    county = sent.get("county_id")
    if county is not None and not await county_exists(ctx, county):
        raise NotFound("counties.not_found", "There is no such county.")
    readings = {name: dict(found) for name, found in draft.readings.items()}
    before = {name: getattr(draft, name) for name in KINDS}
    previous = draft.readings
    changed: set[str] = set()
    for name, value in sent.items():
        stored = value.value if name == "tier" else value
        if name in {"buyers", "sellers"}:
            stored = list(value or [])
        unsettled = readings.get(name, {}).get("state") in rules.PROBLEMS
        if getattr(draft, name) != stored or unsettled:
            setattr(draft, name, stored)
            changed.add(name)
            readings[name] = _acted(readings.get(name), stored)
    confirm = [
        name
        for name in body.confirm
        if name not in sent and readings.get(name, {}).get("state") != "confirmed"
    ]
    unconfirmable = [
        name
        for name in confirm
        if readings.get(name, {}).get("state") not in CONFIRMABLE or not getattr(draft, name)
    ]
    if unconfirmable:
        raise Invalid(
            "intake.cannot_confirm",
            CANNOT_CONFIRM,
            fields=dict.fromkeys(unconfirmable, "Choose or type it."),
        )
    for state, names in (
        ("confirmed", confirm),
        ("left_for_searcher", body.leave_for_searcher),
    ):
        for name in names:
            readings[name] = {**_reading(readings.get(name)), "state": state}
            changed.add(name)
    draft.readings = readings
    draft.corrected = sorted(set(draft.corrected) | changed)
    learned, forgotten = await learn(
        ctx,
        draft,
        previous,
        [
            name
            for name in changed
            if name in KINDS
            and getattr(draft, name) is not None
            and getattr(draft, name) != before[name]
            and readings[name]["state"] == "typed"
        ],
    )
    detail: dict[str, object] = {"fields": sorted(changed)}
    if learned:
        detail["learned"] = sorted(learned)
    if forgotten:
        detail["forgotten"] = forgotten
    await note(ctx, draft.message_id, Step.CHANGED, Result.DONE, detail, draft.id)
    await recheck(ctx, draft)
    return await present_one(ctx, draft)


def _reading(found: dict[str, object] | None) -> dict[str, object]:
    return found or {"state": "typed", "source": None, "options": [], "by": "rules"}


def _acted(found: dict[str, object] | None, value: object) -> dict[str, object]:
    held = _reading(found)
    options = held.get("options")
    for option in options if isinstance(options, list) else []:
        if isinstance(option, dict) and option.get("value") == rules.plain(value):
            return {**held, "state": "chosen", "source": option.get("source")}
    return {**held, "state": "typed", "source": None}


def _valid[T: BaseModel](model: type[T], values: dict[str, object], message: str = INCOMPLETE) -> T:
    try:
        return model.model_validate(values)
    except ValidationError as error:
        fields = {".".join(map(str, e["loc"])): e["msg"] for e in error.errors()}
        raise Invalid("intake.draft_incomplete", message, fields=fields) from None


def _order(draft: IntakeDraft, message: IntakeMessage) -> OrderCreate:
    return _valid(
        OrderCreate,
        {
            "client_id": draft.client_id,
            "product_id": draft.product_id,
            "tier": draft.tier,
            "county_id": draft.county_id,
            "client_file_number": draft.client_file_number,
            "property_street": draft.property_street,
            "property_city": draft.property_city,
            "property_state": draft.property_state,
            "property_zip": draft.property_zip,
            "received_at": message.received_at,
            "parcel_number": draft.parcel_number,
            "instructions": instructions_of(draft),
            "buyers": list(draft.buyers),
            "sellers": list(draft.sellers),
        },
    )


async def _require_settled(ctx: RequestContext, draft: IntakeDraft) -> None:
    if await ctx.db.scalar(select(still_reading()).where(IntakeDraft.id == draft.id)):
        raise Conflict("intake.still_reading", STILL_READING)
    checks = rules.to_check(draft.readings)
    if checks:
        raise Invalid(
            "intake.to_check", TO_CHECK, fields=dict.fromkeys(checks, "Check this first.")
        )


async def confirm_draft(ctx: RequestContext, draft_id: UUID, body: DraftConfirm) -> OrderDetail:
    ctx.require("intake.manage")
    draft = await find_draft(ctx, draft_id)
    require_open(draft)
    await _require_settled(ctx, draft)
    wanted = _order(draft, await _message(ctx, draft))
    like = await alike(ctx, draft.message_id, likeness(wanted.client_id, wanted))
    if like is not None and not body.confirm_duplicate:
        raise Conflict(
            "intake.duplicate_order",
            DUPLICATE.format(number=like.number),
            confirm=["confirm_duplicate"],
        )

    async def still_alone() -> None:
        held = await find_draft(ctx, draft_id, lock=True)
        require_open(held)
        if await intake_paused(ctx):
            raise Conflict("paused", "Automatic orders were paused.")
        if held.client_id not in await automatic_clients(ctx):
            raise Conflict("off", "The client is no longer switched on.")
        if held.corrected:
            raise Conflict("touched", "A person changed this draft.")
        if held.reading != "done":
            raise Conflict("not_ready", "The mail is being read again.")
        found = await alike(ctx, draft.message_id, likeness(wanted.client_id, wanted))
        if found is not None:
            raise Conflict("intake.duplicate_order", DUPLICATE.format(number=found.number))

    made = await create_order(
        ctx,
        wanted,
        {"from_intake": str(draft_id)},
        still_alone if ctx.user_id is None else None,
        wait=True,
    )
    held = await find_draft(ctx, draft_id, lock=True)
    require_open(held)
    await ctx.set_command("intake.confirm_draft")
    held.status = DraftStatus.CREATED
    held.order_id = made.id
    held.duplicate_of_order_id = like.id if like else None
    held.decided_by_id = ctx.user_id
    held.decided_at = ctx.now
    if ctx.user_id is not None and held.read_values is not None:
        held.agreed = held.read_values == shadow_values(held)
    await note(
        ctx,
        held.message_id,
        Step.ORDER_CREATED,
        Result.DONE,
        {
            "order_id": str(made.id),
            "order_number": made.number,
            "automatic": ctx.user_id is None,
        },
        held.id,
    )
    await ctx.db.flush()
    return made


async def create_automatically(ctx: RequestContext, draft_id: UUID) -> None:
    ctx.require("intake.manage")
    draft = await find_draft(ctx, draft_id)
    if draft.status not in OPEN:
        return
    reasons: list[str] = []
    if await intake_paused(ctx):
        code = "paused"
    elif draft.client_id not in await automatic_clients(ctx):
        code = "off"
    elif draft.status is not DraftStatus.READY:
        code = "not_ready"
    else:
        wanted = _order(draft, await _message(ctx, draft))
        like = await alike(ctx, draft.message_id, likeness(wanted.client_id, wanted))
        reasons = await judge(ctx, draft, like is not None)
        code = "not_ready" if reasons else ""
    if code:
        await ctx.set_command("intake.create_automatically")
        detail: dict[str, object] = {"reason": code}
        if reasons:
            detail["reasons"] = reasons
        await note(ctx, draft.message_id, Step.ORDER_CREATED, Result.SKIPPED, detail, draft.id)
        return
    await confirm_draft(ctx, draft_id, DraftConfirm())


async def not_created(ctx: RequestContext, draft_id: UUID, code: str) -> None:
    ctx.require("intake.manage")
    draft = await find_draft(ctx, draft_id, lock=True)
    if draft.status not in OPEN:
        return
    await ctx.set_command("intake.create_automatically")
    await recheck(ctx, draft)
    await note(
        ctx, draft.message_id, Step.ORDER_CREATED, Result.SKIPPED, {"reason": code}, draft.id
    )


async def pause_automatic(ctx: RequestContext, body: AutomaticChange) -> AddressOut:
    ctx.require("clients.manage")
    await ctx.set_command("intake.pause_automatic" if body.paused else "intake.resume_automatic")
    await pause_intake(ctx, body.paused)
    shown = await _active(ctx) if covers(ctx, "intake.view", own=False) else None
    return address_out(ctx, shown, body.paused)


async def apply_to_order(ctx: RequestContext, draft_id: UUID, body: DraftApply) -> OrderDetail:
    ctx.require("intake.manage")
    ctx.require("orders.edit")
    draft = await find_draft(ctx, draft_id, lock=True)
    order_id = draft.duplicate_of_order_id
    like = (await order_facts(ctx, [order_id])).get(order_id) if order_id else None
    if draft.status not in OPEN or order_id is None or like is None:
        raise Conflict("intake.nothing_to_apply", NOTHING_TO_APPLY)
    await _require_settled(ctx, draft)
    changed = {name for name, _, _ in rules.changes(revision(draft), asdict(like))} & set(REVISABLE)
    if not changed:
        raise Conflict("intake.nothing_to_apply", NOTHING_TO_APPLY)
    values = {name: getattr(draft, name) for name in changed - {"instructions"}}
    if "instructions" in changed:
        values["instructions"] = instructions_of(draft)
    wanted = _valid(OrderChange, {**values, **dict(body)}, UNFIT)
    made = await revise_order(ctx, order_id, wanted, {"from_intake": str(draft.id)})
    await ctx.set_command("intake.apply_draft")
    draft.status = DraftStatus.CREATED
    draft.order_id = made.id
    draft.applied = True
    draft.decided_by_id = ctx.user_id
    draft.decided_at = ctx.now
    await note(
        ctx,
        draft.message_id,
        Step.ORDER_CREATED,
        Result.DONE,
        {"order_id": str(made.id), "order_number": made.number, "applied": True},
        draft.id,
    )
    await ctx.db.flush()
    return made


async def dismiss_draft(ctx: RequestContext, draft_id: UUID, body: DraftDismiss) -> DraftDetail:
    ctx.require("intake.manage")
    await ctx.set_command("intake.dismiss_draft", body.reason)
    draft, message = await _lock_both(ctx, draft_id)
    require_open(draft)
    draft.status = DraftStatus.DISMISSED
    draft.dismiss_reason = body.reason
    draft.decided_by_id = ctx.user_id
    draft.decided_at = ctx.now
    others = await ctx.db.scalar(
        select(
            exists().where(
                IntakeDraft.message_id == draft.message_id,
                IntakeDraft.id != draft.id,
                IntakeDraft.status != DraftStatus.DISMISSED,
            )
        )
    )
    if not others:
        message.status = MessageStatus.DISMISSED
    await note(
        ctx, draft.message_id, Step.DISMISSED, Result.DONE, {"reason": body.reason}, draft.id
    )
    return await present_one(ctx, draft)


async def reopen_draft(ctx: RequestContext, draft_id: UUID) -> DraftDetail:
    ctx.require("intake.manage")
    await ctx.set_command("intake.reopen_draft")
    draft, message = await _lock_both(ctx, draft_id)
    if draft.status is not DraftStatus.DISMISSED:
        raise Conflict("intake.draft_not_dismissed", "Only a dismissed draft can be reopened.")
    draft.status = DraftStatus.NEEDS_REVIEW
    draft.dismiss_reason = None
    draft.decided_by_id = None
    draft.decided_at = None
    await note(ctx, draft.message_id, Step.REOPENED, Result.DONE, draft_id=draft.id)
    await recheck(ctx, draft)
    message.status = MessageStatus.DRAFTED
    return await present_one(ctx, draft)


async def retry_draft(ctx: RequestContext, draft_id: UUID) -> DraftDetail:
    ctx.require("intake.manage")
    await ctx.set_command("intake.retry_draft")
    draft, message = await _lock_both(ctx, draft_id)
    require_open(draft)
    if draft.problem == "not_fetched":
        if message.inbound_event_id is None:
            raise Conflict("intake.cannot_retry", CANNOT_RETRY)
        queued = await defer(
            ctx,
            FETCH,
            queueing_lock=f"intake.fetch:{draft.message_id}",
            event=message.inbound_event_id,
        )
        if queued:
            await note(ctx, draft.message_id, Step.RETRIED, Result.DONE)
        return await present_one(ctx, draft)
    if draft.problem in UNRETRYABLE:
        raise Conflict("intake.cannot_retry", CANNOT_RETRY)
    unread_files = await ctx.db.scalar(
        select(
            exists().where(
                IntakeAttachment.message_id == draft.message_id,
                IntakeAttachment.read_state.is_(None),
            )
        )
    )
    await ctx.db.execute(
        update(IntakeDraft)
        .where(IntakeDraft.message_id == draft.message_id)
        .values(reading="reading")
    )
    draft.reading = "reading"
    name, lock = (READ, "intake.read") if unread_files else (CLAUDE, "intake.claude")
    queued = await defer(
        ctx, name, queueing_lock=f"{lock}:{draft.message_id}", message=draft.message_id
    )
    unread = not await ctx.db.scalar(
        select(
            exists().where(
                IntakeEvent.message_id == draft.message_id,
                IntakeEvent.step == Step.READ_EMAIL,
                IntakeEvent.result == Result.DONE,
            )
        )
    )
    if queued or unread:
        await note(ctx, draft.message_id, Step.RETRIED, Result.DONE)
    if unread:
        await reread(ctx, draft.message_id, after=read_email_note(ctx, draft.message_id))
        if message.status is MessageStatus.NEW:
            message.status = MessageStatus.DRAFTED
            if message.inbound_event_id is not None:
                await handled(ctx, message.inbound_event_id)
    return await present_one(ctx, draft)
