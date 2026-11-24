from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from uuid import UUID, uuid7

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from titlecrm.core.catalogue import LEGACY, PERMISSIONS, PermissionScope, grants_of
from titlecrm.core.errors import Forbidden, Unauthorized

COMMAND = text(
    "SELECT set_config('app.command', :command, true), set_config('app.reason', :reason, true)"
)
STEP_UP = timedelta(minutes=5)
IMPERSONATION_BLOCKED = (
    "This is not allowed in a support session; ask the person to do it themselves."
)
BLOCKED_IN_SUPPORT = frozenset(
    {
        "permissions.manage",
        "people.pay.manage",
        "payroll.approve",
        "payroll.publish",
        "loans.approve",
        "auth.second_factors.reset",
        "auth.accounts.invite",
        "auth.sign_in_policy.manage",
        "auth.support_access.manage",
        "auth.sessions.revoke",
        "company.export",
        "chat.use",
        "chat.groups.create",
        "chat.announce",
        "chat.moderate",
        "privacy.requests.manage",
        "reports.export",
        "payroll.view",
        "people.pay.view",
    }
)
HIDDEN_IN_SUPPORT = frozenset(
    {key for old in BLOCKED_IN_SUPPORT for key, _ in LEGACY.get(old, ())}
    - {key for old, kept in LEGACY.items() if old not in BLOCKED_IN_SUPPORT for key, _ in kept}
    | {"people.personal"}
    | {key for key in PERMISSIONS if key.endswith(".export")}
)
PASSKEY_NEEDED = (
    "This needs a sign-in with a passkey or security key; add one in your settings, then sign in"
    " with it."
)


class Scope(StrEnum):
    TENANT = "tenant"
    PLATFORM = "platform"
    ANONYMOUS = "anonymous"


@dataclass(frozen=True, slots=True)
class UserActor:
    user_id: UUID


@dataclass(frozen=True, slots=True)
class SystemActor:
    name: str


type Actor = UserActor | SystemActor


@dataclass(frozen=True, slots=True)
class Impersonation:
    by: UUID
    tenant_id: UUID
    name: str
    reason: str


@dataclass(frozen=True, slots=True)
class HeldRole:
    id: UUID
    name: str
    primary: bool
    ends_at: datetime | None


@dataclass(frozen=True, slots=True)
class Resolved:
    held: frozenset[str]
    withheld: frozenset[str] = frozenset()
    grants: Mapping[str, PermissionScope] | None = None
    version: str | None = None
    roles: tuple[HeldRole, ...] = ()


@dataclass(frozen=True, slots=True, kw_only=True)
class RequestContext:
    scope: Scope
    actor: Actor
    tenant_id: UUID | None = None
    capabilities: frozenset[str] = frozenset()
    now: datetime = field(default_factory=lambda: datetime.now(UTC))
    request_id: str = field(default_factory=lambda: f"req_{uuid7().hex}")
    session: AsyncSession | None = None
    session_id: UUID | None = None
    stepped_up_at: datetime | None = None
    passkey_session: bool = False
    second_factor_required: bool = True
    withheld: frozenset[str] = frozenset()
    impersonation: Impersonation | None = None
    granted: Mapping[str, PermissionScope] | None = None
    access_version: str | None = None
    roles: tuple[HeldRole, ...] = ()

    def __post_init__(self) -> None:
        if (self.scope is Scope.TENANT) != (self.tenant_id is not None):
            raise ValueError("a company transaction needs a tenant, and only it may have one")

    @property
    def db(self) -> AsyncSession:
        if self.session is None:
            raise RuntimeError("no transaction is open for this context")
        return self.session

    @property
    def user_id(self) -> UUID | None:
        return self.actor.user_id if isinstance(self.actor, UserActor) else None

    def require(self, capability: str) -> None:
        if self.impersonation is not None and capability in BLOCKED_IN_SUPPORT:
            raise blocked().about(capability)
        if capability in self.capabilities:
            return
        if capability in self.withheld and self.impersonation is not None:
            raise blocked().about(capability)
        if capability in self.withheld:
            raise Forbidden("auth.passkey_required", PASSKEY_NEEDED).about(capability)
        raise Forbidden("permissions.missing", f"This needs the {capability} permission.").about(
            capability
        )

    @property
    def grants(self) -> Mapping[str, PermissionScope]:
        found = grants_of(self.capabilities) if self.granted is None else self.granted
        if self.impersonation is None:
            return found
        return {key: scope for key, scope in found.items() if key not in HIDDEN_IN_SUPPORT}

    def scope_of(self, permission: str) -> PermissionScope | None:
        return self.grants.get(permission)

    def require_member(self) -> None:
        if self.scope is not Scope.TENANT or self.user_id is None:
            raise Forbidden("permissions.members_only", "This is for company members only.")

    def require_platform(self) -> None:
        if self.scope is not Scope.PLATFORM:
            raise Forbidden("platform.only", "This is for platform staff only.")

    def forbid_impersonation(self) -> None:
        if self.impersonation is not None:
            raise blocked()

    def require_passkey_session(self) -> None:
        if not self.passkey_session:
            raise Forbidden("auth.passkey_required", PASSKEY_NEEDED)

    def require_step_up(self) -> None:
        self.forbid_impersonation()
        if self.stepped_up_at is None or self.now - self.stepped_up_at >= STEP_UP:
            raise Unauthorized(
                "auth.step_up_required",
                "Confirm it is you with your passkey, authenticator code or a recovery code, then"
                " try again.",
            )

    async def set_command(self, name: str, reason: str | None = None) -> None:
        await self.db.execute(COMMAND, {"command": name, "reason": reason or ""})

    def settings(self) -> dict[str, str]:
        return {
            "scope": self.scope.value,
            "tenant": str(self.tenant_id or ""),
            "user": str(self.user_id or ""),
            "request": self.request_id,
            "impersonator": str(self.impersonation.by) if self.impersonation else "",
        }


def platform_context(name: str, now: datetime | None = None) -> RequestContext:
    return RequestContext(
        scope=Scope.PLATFORM, actor=SystemActor(name), now=now or datetime.now(UTC)
    )


def blocked() -> Forbidden:
    return Forbidden("auth.impersonation_blocked", IMPERSONATION_BLOCKED)
