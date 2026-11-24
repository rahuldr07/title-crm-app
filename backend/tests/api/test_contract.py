from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid7

import pytest
import schemathesis
from fastapi.routing import APIRoute
from httpx2 import MockTransport, Response
from hypothesis import HealthCheck
from hypothesis import settings as fuzz_settings
from schemathesis import Case
from schemathesis.config import SchemathesisConfig
from schemathesis.specs.openapi.schemas import OpenApiSchema
from sqlalchemy import Engine, func, insert
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.middleware import Middleware

from scripts.contract import CONTRACT, render
from tests.auth.conftest import ORIGIN, PADDING, RP_ID, account, master_keyset
from tests.conftest import provision
from tests.permissions.conftest import join_role
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.middleware import FloodLimitMiddleware
from titlecrm.infrastructure import pwned
from titlecrm.main import create_app
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE, csrf_token
from titlecrm.modules.auth.flows import new_token
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.models import AccountSession, LoginChallenge
from titlecrm.modules.auth.rules import ABSOLUTE, CHALLENGE_LIFETIME
from titlecrm.modules.permissions.models import BuiltinRole

PREFIXES = ("/api/", "/public/v1/", "/hooks/v1/", "/health/")
WRONG_ANSWER = SchemathesisConfig.from_dict(
    {
        "operations": [
            {
                "include-path-regex": (
                    "^/api/(auth/((step-up|unlock|links|password-reset|second-factors)/"
                    "|invite/accept$|recovery/complete$|second-factor-reset/complete$|password$"
                    "|email-change/confirm$|sign-ins$|security-events$)"
                    "|counties/(add$|[^/]+/(change$|links/(add$|[^/]+/change$)))"
                    "|notifications$|permissions/(changes|roles/|accounts/[^/]+/access)"
                    "|sla/(settings/change|splits/set)$|audit/entries$"
                    "|workflow/change$|attendance/|leave/|payroll/|assignment/|loans/|loans$|petty-cash/|recruitment/"
                    "|payslips/claims/add$"
                    "|orders/[^/]+/stages/[^/]+/(assign|reassign|unassign)$"
                    "|orders$|orders/(add|preview)$|orders/[^/]+/(change|notes/add|costs/add)$|staff/(add$|import$|[^/]+/(change|leave|notice|reactivate|invite|role)$)"
                    "|reports/|company/exports/|platform/tenants/[^/]+/(retention/change$|deletion/|exports/)|quality/settings/change$|orders/[^/]+/ratings/rate$"
                    "|promise-rules/(add$|[^/]+/change$)"
                    "|privacy/(retention/change$|requests/add$|requests/[^/]+/process$)"
                    "|leads$|invoices(/unbilled|/matrix|/summary)?$|rate-cards$|quality/entries$|staff$"
                    "|staff/[^/]+/history$|privacy/requests$|company/exports$"
                    "|platform/(tenants|events)$"
                    "|intake/drafts$|intake/drafts/[^/]+/(change|dismiss)$"
                    "|leads/(add$|import$|settings/change$|[^/]+/(change$|contacts/add$|contacts/[^/]+/change$)))"
                ),
                "checks": {
                    "negative_data_rejection": {
                        "expected-statuses": [
                            "400",
                            "401",
                            "403",
                            "404",
                            "405",
                            "406",
                            "409",
                            "413",
                            "415",
                            "422",
                            "428",
                            "429",
                            "5xx",
                        ]
                    },
                    "positive_data_acceptance": {
                        "expected-statuses": [
                            "2xx",
                            "401",
                            "403",
                            "404",
                            "409",
                            "410",
                            "413",
                            "422",
                            "429",
                            "5xx",
                        ]
                    },
                },
            },
            {
                "include-path-regex": (
                    "^/api/(orders/list$|orders/budget-risks$|orders/[^/]+/neighbours$|invoices/list$)"
                ),
                "checks": {
                    "negative_data_rejection": {
                        "expected-statuses": [
                            "400",
                            "401",
                            "403",
                            "404",
                            "405",
                            "406",
                            "409",
                            "413",
                            "415",
                            "422",
                            "428",
                            "429",
                        ]
                    },
                    "positive_data_acceptance": {
                        "expected-statuses": [
                            "2xx",
                            "401",
                            "403",
                            "404",
                            "409",
                            "410",
                            "413",
                            "422",
                            "429",
                        ]
                    },
                },
            },
        ]
    }
)
UNCLOSED = pytest.mark.filterwarnings(
    "ignore:Exception ignored while calling deallocator"
    " <function MemoryObject(Send|Receive)Stream.__del__"
    ":pytest.PytestUnraisableExceptionWarning"
)


@pytest.fixture(scope="module")
def contract(app_url: str) -> Iterator[OpenApiSchema]:
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("TITLECRM_ENVIRONMENT", "test")
        patch.setenv("TITLECRM_DATABASE_URL", app_url)
        patch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
        patch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
        patch.setenv("TITLECRM_ALLOWED_ORIGINS", f'["{ORIGIN}"]')
        patch.setenv("TITLECRM_PASSKEY_RP_ID", RP_ID)
        patch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
        patch.setattr(pwned, "TRANSPORT", MockTransport(lambda _: Response(200, text=PADDING)))
        settings.cache_clear()
        crypto.master.cache_clear()
        app = create_app()
        app.user_middleware = [
            Middleware(FloodLimitMiddleware, limit="100000/minute")
            if found.cls is FloodLimitMiddleware
            else found
            for found in app.user_middleware
        ]
        app.state.client_failures = ClientFailures("100000/hour")
        yield schemathesis.openapi.from_asgi("/openapi.json", app, config=WRONG_ANSWER)
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


schema = schemathesis.pytest.from_fixture("contract")


@dataclass(frozen=True)
class Fuzzer:
    owner: Engine
    tenant: UUID
    account: UUID

    def fresh(self) -> tuple[dict[str, str], dict[str, str]]:
        (session, session_hash), (challenge, challenge_hash) = new_token(), new_token()
        who, session_id = {"tenant_id": self.tenant, "account_id": self.account}, uuid7()
        with self.owner.begin() as db:
            db.execute(
                insert(AccountSession).values(
                    id=session_id,
                    token_hash=session_hash,
                    method="password+passkey",
                    last_seen_at=func.now(),
                    expires_at=func.now() + ABSOLUTE,
                    step_up_at=func.now(),
                    **who,
                )
            )
            db.execute(
                insert(LoginChallenge).values(
                    id=uuid7(),
                    token_hash=challenge_hash,
                    expires_at=func.now() + CHALLENGE_LIFETIME,
                    kind="enrol",
                    **who,
                )
            )
        headers = {"x-csrf-token": csrf_token(session_id)}
        return headers, {COOKIE: session, CHALLENGE_COOKIE: challenge}


@pytest.fixture
async def fuzzer(contract: OpenApiSchema, company_engine: AsyncEngine, owner: Engine) -> Fuzzer:
    tenant = await provision(company_engine)
    who = await account(company_engine, tenant, f"fuzz-{tenant.hex}@x.co")
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    return Fuzzer(owner, tenant, who)


def test_the_committed_contract_is_current() -> None:
    assert CONTRACT.read_text(encoding="utf-8") == render()


def test_every_route_lives_under_a_known_prefix_with_a_unique_operation_id() -> None:
    routes = [route for route in create_app().routes if isinstance(route, APIRoute)]
    assert [route.path for route in routes if not route.path.startswith(PREFIXES)] == []
    ids = [route.unique_id for route in routes]
    assert len(ids) == len(set(ids))


def test_every_operation_declares_the_problem_responses() -> None:
    document = create_app().openapi()
    missing = [
        f"{method} {path}"
        for path, operations in document["paths"].items()
        for method, operation in operations.items()
        if not {"400", "401", "403", "404", "409", "422", "500"} <= operation["responses"].keys()
    ]
    assert missing == []


def test_a_route_without_a_tag_cannot_be_added() -> None:
    app = create_app()
    with pytest.raises(IndexError):
        app.add_api_route("/api/untagged", lambda: None)


@UNCLOSED
@schema.exclude(path="/api/chat/stream").parametrize()
@fuzz_settings(suppress_health_check=[HealthCheck.filter_too_much, HealthCheck.too_slow])
def test_every_operation_honours_its_contract(case: Case[Any], fuzzer: Fuzzer) -> None:
    headers, cookies = fuzzer.fresh()
    case.call_and_validate(headers=headers, cookies=cookies)


@UNCLOSED
def test_the_fuzzer_reaches_authenticated_routes(contract: OpenApiSchema, fuzzer: Fuzzer) -> None:
    headers, cookies = fuzzer.fresh()
    response = contract["/api/auth/sessions"]["GET"].Case().call(headers=headers, cookies=cookies)
    assert response.status_code == 200
