from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from uuid import UUID, uuid7

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from titlecrm.core.errors import Forbidden, Unauthorized

COMMAND = text(
    "SELECT set_config('app.command', :command, true), set_config('app.reason', :reason, true)"
)
STEP_UP = timedelta(minutes=5)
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
class Resolved:
    held: frozenset[str]
    withheld: frozenset[str] = frozenset()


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
        if capability in self.capabilities:
            return
        if capability in self.withheld:
            raise Forbidden("auth.passkey_required", PASSKEY_NEEDED).about(capability)
        raise Forbidden("permissions.missing", f"This needs the {capability} permission.").about(
            capability
        )

    def require_platform(self) -> None:
        if self.scope is not Scope.PLATFORM:
            raise Forbidden("platform.only", "This is for platform staff only.")

    def require_step_up(self) -> None:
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
        }
