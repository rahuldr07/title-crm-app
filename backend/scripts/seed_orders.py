from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from scripts.seed_base import Seeder, build, scaled_counties, scaled_orders
from scripts.seed_data import OrderSpec
from titlecrm.modules.orders import rules as orders_rules
from titlecrm.modules.orders import service as orders_service
from titlecrm.modules.orders.schemas import (
    OrderCancel,
    OrderCreate,
    OrderMove,
    OrderOut,
    OrderReopen,
    RatingCreate,
)

PATH = ("search", "wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent")
MOVER = {
    "wip": "search",
    "search_qc": "search",
    "typing": "search_qc",
    "typing_qc": "typing",
    "rts": "typing_qc",
    "upload": "rts",
    "sent": "rts",
}
POOLS = {
    "search": "Search",
    "search_qc": "Search QC",
    "typing": "Typing",
    "typing_qc": "Typing QC",
    "rts": "RTS",
}
GOALS = {"hold": "typing", "doc_req": "typing", "reopened": "sent"}
STEP = timedelta(minutes=90)
SCORES = (
    (5, 5, 5),
    (4, 5, 4),
    (5, 4, 5),
    (3, 4, 5),
    (5, 5, 4),
    (4, 4, 4),
    (2, 3, 4),
    (5, 4, 4),
)
EXTRAS = (
    ("CSS", "COS", "canceled", "Client withdrew the request"),
    ("MGR", "LIEN", "hold", "Waiting on the client for the payoff statement"),
    ("MGR", "COS", "reopened", "Client asked for the legal description to be rechecked"),
)
STREETS = ("14 Mill Rd", "902 Oak Ave", "55 Quarry Ln", "7 Harbor St", "310 Ridge Dr")
EXTRA_AGE = timedelta(days=2)


@dataclass(frozen=True, slots=True)
class Crew:
    search: UUID
    search_qc: UUID
    typing: UUID
    typing_qc: UUID
    rts: UUID


@dataclass(frozen=True, slots=True)
class Plan:
    file_number: str
    client: str
    product: str
    status: str
    state: str
    county: str
    street: str
    city: str
    received: datetime
    crew: Crew
    spacing: timedelta
    marks: tuple[tuple[int, int, int], tuple[int, int, int]]
    note: str | None = None


def crew_for(seed: Seeder, spec: OrderSpec | None, turn: int) -> Crew:
    named: dict[str, str | None] = {}
    if spec is not None:
        named = {
            "search": spec.search,
            "search_qc": spec.search_qc,
            "typing": spec.typing,
            "typing_qc": spec.typing_qc,
            "rts": spec.rts,
        }
    chosen: dict[str, UUID] = {}
    for stage, department in POOLS.items():
        key = named.get(stage)
        if key and key in seed.accounts:
            chosen[stage] = seed.accounts[key]
            continue
        members = [seed.accounts[k] for k in seed.people_in(department) if k in seed.accounts]
        pick = members[turn % len(members)]
        if stage == "typing_qc" and pick == chosen["typing"]:
            pick = members[(turn + 1) % len(members)]
        chosen[stage] = pick
    return Crew(**chosen)


def stamp(plan: Plan, step: int, anchor: datetime) -> datetime:
    return min(plan.received + plan.spacing * step, anchor)


@dataclass(frozen=True, slots=True)
class Step:
    to: str
    number: int
    reason: str | None = None


async def advance(seed: Seeder, plan: Plan, order: OrderOut, step: Step) -> OrderOut:
    actor = getattr(plan.crew, MOVER.get(step.to, "typing"))
    async with seed.open(actor, stamp(plan, step.number, seed.anchor)) as ctx:
        return await orders_service.move_order(
            ctx,
            order.id,
            build(
                OrderMove,
                to=step.to,
                expected_status=order.status,
                lock_version=order.lock_version,
                reason=step.reason,
            ),
        )


async def mark(seed: Seeder, plan: Plan, order: OrderOut, stage: str, step: int) -> None:
    searching = stage == "search"
    checker = plan.crew.search_qc if searching else plan.crew.typing_qc
    scores = plan.marks[0 if searching else 1]
    async with seed.open(checker, stamp(plan, step, seed.anchor)) as ctx:
        await orders_service.rate_order(
            ctx,
            order.id,
            build(
                RatingCreate,
                stage=stage,
                accuracy=scores[0],
                completeness=scores[1],
                format=scores[2],
                note="Vesting deed date, page 2" if orders_rules.is_defect(min(scores)) else None,
            ),
        )
    seed.counts["ratings"] += 1


async def create(seed: Seeder, plan: Plan) -> OrderOut:
    async with seed.open(seed.admin, plan.received) as ctx:
        made = await orders_service.create_order(
            ctx,
            build(
                OrderCreate,
                client_id=seed.clients[plan.client],
                product_id=seed.products[plan.product],
                client_file_number=plan.file_number,
                property_street=plan.street,
                property_city=plan.city,
                property_state=plan.state,
                county_id=seed.counties.get((plan.state, plan.county)),
                received_at=plan.received,
            ),
        )
    seed.counts["orders"] += 1
    return OrderOut.model_validate(made.model_dump())


async def cancel(seed: Seeder, plan: Plan, order: OrderOut) -> None:
    async with seed.open(seed.admin, stamp(plan, 1, seed.anchor)) as ctx:
        await orders_service.cancel_order(
            ctx,
            order.id,
            build(
                OrderCancel,
                expected_status=order.status,
                lock_version=order.lock_version,
                reason=plan.note,
            ),
        )


async def reopen(seed: Seeder, plan: Plan, order: OrderOut, step: int) -> None:
    async with seed.open(seed.admin, stamp(plan, step, seed.anchor)) as ctx:
        await orders_service.reopen_order(
            ctx,
            order.id,
            build(
                OrderReopen,
                expected_status=order.status,
                lock_version=order.lock_version,
                reason=plan.note or "Recheck",
                to="upload",
            ),
        )


async def walk(seed: Seeder, plan: Plan) -> UUID:
    order = await create(seed, plan)
    if plan.status == "canceled":
        await cancel(seed, plan, order)
        return order.id
    goal = GOALS.get(plan.status, plan.status)
    steps = PATH[1 : PATH.index(goal) + 1]
    for number, target in enumerate(steps, start=1):
        if target in {"typing", "rts"}:
            await mark(seed, plan, order, "search" if target == "typing" else "typing", number)
        order = await advance(seed, plan, order, Step(target, number))
    count = len(steps) + 1
    if plan.status == "typing_qc":
        await mark(seed, plan, order, "typing", count)
    if plan.status in {"hold", "doc_req"}:
        await advance(seed, plan, order, Step(plan.status, count, plan.note or "Waiting"))
    if plan.status == "reopened":
        await reopen(seed, plan, order, count + 1)
    return order.id


def design_plans(seed: Seeder) -> list[Plan]:
    return [
        Plan(
            file_number=spec.file_number,
            client=spec.client,
            product=spec.product,
            status=spec.status,
            state=spec.state,
            county=spec.county,
            street=spec.street,
            city=spec.city,
            received=seed.shifted(spec.received),
            crew=crew_for(seed, spec, turn),
            spacing=STEP,
            marks=(SCORES[turn % len(SCORES)], SCORES[(turn + 3) % len(SCORES)]),
        )
        for turn, spec in enumerate(scaled_orders(seed.options.scale))
    ]


def extra_plans(seed: Seeder, offset: int) -> list[Plan]:
    counties = scaled_counties(seed.options.scale)
    plans: list[Plan] = []
    for number, (client, product, status, note) in enumerate(EXTRAS):
        if client not in seed.clients:
            continue
        county = counties[number % len(counties)]
        plans.append(
            Plan(
                file_number=f"EX{9000 + number}-1",
                client=client,
                product=product,
                status=status,
                state=county.state,
                county=county.name,
                street=STREETS[number % len(STREETS)],
                city=county.name,
                received=seed.anchor - EXTRA_AGE - timedelta(hours=number * 3),
                crew=crew_for(seed, None, offset + number),
                spacing=STEP,
                marks=(SCORES[(offset + number) % len(SCORES)], SCORES[1]),
                note=note,
            )
        )
    return plans


async def current_work(seed: Seeder) -> None:
    for plan in [*design_plans(seed), *extra_plans(seed, 5)]:
        await walk(seed, plan)
