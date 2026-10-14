from uuid import UUID

from sqlalchemy import update

from scripts.seed_base import Options, Seeder, build, iso, scaled_staff
from scripts.seed_data import ADMIN_KEY
from titlecrm.modules.auth import active_accounts_by_email
from titlecrm.modules.auth.models import Account, AccountStatus, AuthEmail
from titlecrm.modules.auth.passwords import hash_password
from titlecrm.modules.permissions import queries as permission_queries
from titlecrm.modules.staff import queries as staff_queries
from titlecrm.modules.staff import service as staff_service
from titlecrm.modules.staff.schemas import (
    DepartmentCreate,
    InviteStaffCreate,
    PayUpdate,
    StaffCreate,
)

EXTRA_DEPARTMENT = ("Doc Req", "Chasing a missing document")
CODE_PREFIX = "KA"


async def adopt_admin(seed: Seeder, email: str) -> UUID:
    async with seed.open() as ctx:
        found = await active_accounts_by_email(ctx, [email])
    seed.accounts[ADMIN_KEY] = found[email.casefold()]
    return seed.accounts[ADMIN_KEY]


async def departments(seed: Seeder) -> None:
    await seed.call(
        None,
        None,
        staff_service.create_department,
        build(DepartmentCreate, name=EXTRA_DEPARTMENT[0], description=EXTRA_DEPARTMENT[1]),
    )
    seed.counts["departments"] += 1
    async with seed.open() as ctx:
        seed.departments = {d.name: d.id for d in await staff_queries.departments(ctx)}
        seed.roles = {role.key: role.id for role in await permission_queries.roles(ctx) if role.key}


def address_for(options: Options, key: str) -> str:
    person = next(p for p in scaled_staff(options.scale) if p.key == key)
    return f"{person.email.partition('@')[0]}@{options.domain}"


async def staff(seed: Seeder) -> None:
    people = [p for p in scaled_staff(seed.options.scale) if p.key != ADMIN_KEY]
    for number, person in enumerate(people, start=1):
        made = await seed.call(
            None,
            None,
            staff_service.create_staff,
            build(
                StaffCreate,
                full_name=person.name,
                work_email=address_for(seed.options, person.key),
                employee_code=f"{CODE_PREFIX}{number:03d}",
                joined_on=iso(person.joined),
                daily_target_count=person.target,
                department_ids=[seed.departments[name] for name in person.departments],
            ),
        )
        await seed.call(
            None,
            None,
            staff_service.set_pay,
            made.id,
            build(PayUpdate, annual_ctc=f"{person.ctc}.00"),
        )
        role = None if person.role == "staff" else seed.roles[person.role]
        invited = await seed.call(
            None,
            None,
            staff_service.invite_staff,
            made.id,
            build(InviteStaffCreate, role_id=role),
        )
        if invited.staff.account_id is None:
            raise RuntimeError(f"inviting {person.name} made no account")
        seed.members[person.key] = made.id
        seed.accounts[person.key] = invited.staff.account_id
        seed.counts["staff"] += 1
        seed.counts["accounts"] += 1


async def sign_ins(seed: Seeder) -> None:
    invites = [
        account
        for key, account in seed.accounts.items()
        if key != ADMIN_KEY or seed.options.with_passwords
    ]
    async with seed.open() as ctx:
        await ctx.set_command("seed.suppress_invites")
        await ctx.db.execute(
            update(AuthEmail)
            .where(AuthEmail.account_id.in_(invites), AuthEmail.sent_at.is_(None))
            .values(sent_at=ctx.now, sealed_token=None, provider_id="seed")
        )
    if not seed.options.with_passwords:
        return
    hashed = await hash_password(seed.options.password)
    async with seed.open() as ctx:
        await ctx.set_command("seed.set_passwords")
        await ctx.db.execute(
            update(Account)
            .where(Account.id.in_(list(seed.accounts.values())))
            .values(password_hash=hashed, status=AccountStatus.ACTIVE)
        )
    seed.counts["sign_ins"] = len(seed.accounts)
