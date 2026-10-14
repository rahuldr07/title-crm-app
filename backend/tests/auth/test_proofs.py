import base64
import json
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import PASSWORD, WRONG, account
from tests.auth.test_links import forgot
from titlecrm.core.config import settings
from titlecrm.modules.auth import proofs
from titlecrm.modules.auth.proofs import Challenge, Gate, Purpose, Tuning, Verdict

KEY = b"k" * 32
CLIENT = "testclient"
NOW = datetime(2026, 10, 14, 12, 0, tzinfo=UTC)
COST = 40


def fresh(purpose: Purpose = Purpose.SIGN_IN, client: str = CLIENT) -> Challenge:
    return proofs.issue(purpose, client, NOW, Tuning(KEY, COST, 300))


def answer(challenge: Challenge) -> str:
    solution = proofs.solve(challenge)
    assert solution is not None
    return proofs.payload_of(challenge, solution)


def check(raw: str, purpose: Purpose = Purpose.SIGN_IN, now: datetime = NOW) -> Verdict:
    return proofs.verify(raw, proofs.bound(purpose, CLIENT), now, KEY)[0]


def forged(raw: str, change: Any) -> str:
    body = json.loads(base64.b64decode(raw))
    change(body)
    return base64.b64encode(json.dumps(body).encode()).decode()


def test_a_solved_challenge_verifies() -> None:
    assert check(answer(fresh())) is Verdict.OK


def test_the_solution_is_the_pbkdf2_counter_with_a_signed_key_prefix() -> None:
    made = fresh()
    solution = proofs.solve(made)
    assert solution is not None
    assert made.parameters["algorithm"] == "PBKDF2/SHA-256"
    assert solution["derivedKey"].startswith(made.parameters["keyPrefix"])
    assert solution["counter"] >= COST


def test_a_changed_parameter_breaks_the_signature() -> None:
    raw = answer(fresh())

    def easier(body: dict[str, Any]) -> None:
        body["challenge"]["parameters"]["keyPrefix"] = ""

    assert check(forged(raw, easier)) is Verdict.BAD_SIGNATURE


def test_a_missing_or_wrong_signature_is_refused() -> None:
    raw = answer(fresh())

    def strip(body: dict[str, Any]) -> None:
        del body["challenge"]["signature"]

    def swap(body: dict[str, Any]) -> None:
        body["challenge"]["signature"] = "0" * 64

    assert check(forged(raw, strip)) is Verdict.MALFORMED
    assert check(forged(raw, swap)) is Verdict.BAD_SIGNATURE


def test_a_lower_cost_cannot_be_substituted() -> None:
    raw = answer(fresh())

    def cheaper(body: dict[str, Any]) -> None:
        body["challenge"]["parameters"]["cost"] = 1

    assert check(forged(raw, cheaper)) is Verdict.BAD_SIGNATURE


def test_the_answer_must_come_from_the_derived_key() -> None:
    raw = answer(fresh())

    def wrong(body: dict[str, Any]) -> None:
        body["solution"]["counter"] += 1

    assert check(forged(raw, wrong)) is Verdict.WRONG_SOLUTION


@pytest.mark.parametrize("counter", [-1, 2**32, True, 1.5, "7", None])
def test_a_counter_outside_the_range_or_not_a_whole_number_is_refused(counter: Any) -> None:
    raw = answer(fresh())

    def put(body: dict[str, Any]) -> None:
        body["solution"]["counter"] = counter

    assert check(forged(raw, put)) is Verdict.WRONG_SOLUTION


def test_an_expired_challenge_is_refused() -> None:
    raw = answer(fresh())
    assert check(raw, now=NOW + timedelta(seconds=301)) is Verdict.EXPIRED


def test_a_challenge_is_bound_to_its_purpose_and_client() -> None:
    raw = answer(fresh())
    assert check(raw, Purpose.RESET) is Verdict.WRONG_BINDING
    assert proofs.verify(raw, proofs.bound(Purpose.SIGN_IN, "10.0.0.9"), NOW, KEY)[0] is (
        Verdict.WRONG_BINDING
    )


def test_a_challenge_signed_with_another_key_is_refused() -> None:
    other = proofs.issue(Purpose.SIGN_IN, CLIENT, NOW, Tuning(b"x" * 32, COST, 300))
    assert check(answer(other)) is Verdict.BAD_SIGNATURE


@pytest.mark.parametrize(
    "raw", ["", "not base64!", base64.b64encode(b"[]").decode(), base64.b64encode(b"{}").decode()]
)
def test_malformed_payloads_are_refused(raw: str) -> None:
    assert check(raw) is Verdict.MALFORMED


def test_an_oversized_payload_is_refused_before_it_is_decoded() -> None:
    assert check("A" * (proofs.MOST_PAYLOAD + 1)) is Verdict.MALFORMED


def test_unknown_parameters_and_odd_shapes_are_refused() -> None:
    raw = answer(fresh())

    def extra(body: dict[str, Any]) -> None:
        body["challenge"]["parameters"]["memoryCost"] = 1

    def cost(body: dict[str, Any]) -> None:
        body["challenge"]["parameters"]["cost"] = 10**9

    def algorithm(body: dict[str, Any]) -> None:
        body["challenge"]["parameters"]["algorithm"] = "SHA-256"

    for change in (extra, cost, algorithm):
        assert check(forged(raw, change)) is Verdict.MALFORMED


def test_a_deliberately_shifted_nonce_cannot_reuse_another_solution() -> None:
    first, second = fresh(), fresh()
    solution = proofs.solve(first)
    assert solution is not None
    spliced = proofs.payload_of(Challenge(second.parameters, second.signature), solution)
    assert check(spliced) is Verdict.WRONG_SOLUTION


@pytest.fixture
def on(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("TITLECRM_ALTCHA_ENABLED", "true")
    monkeypatch.setenv("TITLECRM_ALTCHA_AFTER_FAILURES", "2")
    monkeypatch.setenv("TITLECRM_ALTCHA_COST", str(COST))
    settings.cache_clear()
    cast(FastAPI, client.app).state.proof_gate = Gate()
    return client


def challenge_for(client: TestClient, purpose: str) -> Challenge:
    body = client.get("/api/auth/proof-challenge", params={"purpose": purpose}).json()
    assert body["required"] is True
    return Challenge(body["challenge"]["parameters"], body["challenge"]["signature"])


def sign_in(client: TestClient, email: str, secret: str, proof: str | None = None) -> Any:
    return client.post(
        "/api/auth/sign-in/password", json={"email": email, "password": secret, "proof": proof}
    )


def test_it_is_off_by_default(client: TestClient) -> None:
    body = client.get("/api/auth/proof-challenge", params={"purpose": "sign_in"}).json()
    assert body == {"required": False, "challenge": None}


async def test_sign_in_asks_for_a_proof_only_after_repeated_failures(
    on: TestClient, company_engine: AsyncEngine, coded: UUID
) -> None:
    email = f"altcha-{coded.hex}@acme.example"
    await account(company_engine, coded, email)
    assert on.get("/api/auth/proof-challenge", params={"purpose": "sign_in"}).json() == {
        "required": False,
        "challenge": None,
    }
    for _ in range(2):
        assert sign_in(on, email, WRONG).status_code == 401
    refused = sign_in(on, email, PASSWORD)
    assert (refused.status_code, refused.json()["code"]) == (422, "auth.proof_required")
    proof = answer(challenge_for(on, "sign_in"))
    assert sign_in(on, email, PASSWORD, proof).status_code == 200


async def test_a_proof_works_once(on: TestClient, company_engine: AsyncEngine, coded: UUID) -> None:
    email = f"once-{coded.hex}@acme.example"
    await account(company_engine, coded, email)
    for _ in range(2):
        sign_in(on, email, WRONG)
    proof = answer(challenge_for(on, "sign_in"))
    assert sign_in(on, email, WRONG, proof).status_code == 401
    again = sign_in(on, email, WRONG, proof)
    assert (again.status_code, again.json()["code"]) == (422, "auth.proof_required")


async def test_a_proof_for_another_purpose_does_not_open_sign_in(
    on: TestClient, company_engine: AsyncEngine, coded: UUID
) -> None:
    email = f"purpose-{coded.hex}@acme.example"
    await account(company_engine, coded, email)
    for _ in range(2):
        sign_in(on, email, WRONG)
    other = cast(FastAPI, on.app).state.proof_gate.issue(Purpose.RESET, CLIENT, datetime.now(UTC))
    refused = sign_in(on, email, PASSWORD, answer(other))
    assert (refused.status_code, refused.json()["code"]) == (422, "auth.proof_required")


def test_a_password_reset_request_asks_for_a_proof_after_the_allowance(on: TestClient) -> None:
    for _ in range(2):
        assert forgot(on, "anyone@acme.example").status_code == 202
    refused = forgot(on, "anyone@acme.example")
    assert (refused.status_code, refused.json()["code"]) == (422, "auth.proof_required")
    proof = answer(challenge_for(on, "reset"))
    sent = on.post(
        "/api/auth/password-reset", json={"email": "anyone@acme.example", "proof": proof}
    )
    assert sent.status_code == 202


def test_a_recovery_request_asks_for_its_own_proof(on: TestClient) -> None:
    for _ in range(2):
        assert on.post("/api/auth/recovery", json={"email": "x@acme.example"}).status_code == 202
    refused = on.post("/api/auth/recovery", json={"email": "x@acme.example"})
    assert refused.json()["code"] == "auth.proof_required"
    proof = answer(challenge_for(on, "recovery"))
    ok = on.post("/api/auth/recovery", json={"email": "x@acme.example", "proof": proof})
    assert ok.status_code == 202


def test_zero_allowance_means_always_on(on: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ALTCHA_AFTER_FAILURES", "0")
    settings.cache_clear()
    assert forgot(on, "first@acme.example").json()["code"] == "auth.proof_required"
    assert challenge_for(on, "reset")


def test_the_challenge_endpoint_needs_a_known_purpose(on: TestClient) -> None:
    assert on.get("/api/auth/proof-challenge", params={"purpose": "other"}).status_code == 422
