import pytest

from tests.auth.conftest import breach_range, breached
from titlecrm.core.config import settings
from titlecrm.core.errors import Invalid
from titlecrm.modules.auth import passwords
from titlecrm.modules.auth.passwords import (
    HASHER,
    hash_password,
    screened,
    verify_password,
    weakness,
)

STRONG = "lantern orbit mangrove quietly"


@pytest.fixture
def pepper(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", "postgresql://app@localhost/titlecrm")
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "pepper one")
    settings.cache_clear()


async def test_a_password_verifies_and_its_hash_names_the_pepper(pepper: None) -> None:
    stored = await hash_password(STRONG)
    assert stored.startswith("p1$$argon2id$v=19$m=65536,t=3,p=4$")
    assert await verify_password(STRONG, stored) == (True, None)
    assert (await verify_password("wrong " + STRONG, stored))[0] is False


async def test_the_same_password_under_another_pepper_does_not_verify(
    pepper: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    stored = await hash_password(STRONG)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "pepper two")
    settings.cache_clear()
    assert (await verify_password(STRONG, stored))[0] is False


async def test_an_outdated_hash_is_replaced_on_sign_in(
    pepper: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(passwords, "HASHER", type(HASHER)(time_cost=2))
    old = await hash_password(STRONG)
    monkeypatch.setattr(passwords, "HASHER", HASHER)
    ok, fresh = await verify_password(STRONG, old)
    assert ok
    assert fresh is not None
    assert "t=3" in fresh


async def test_an_unknown_account_still_costs_a_hash(pepper: None) -> None:
    assert await verify_password(STRONG, None) == (False, None)


@pytest.mark.parametrize(
    ("password", "reason"),
    [
        ("short one", "12 to 128"),
        ("x" * 129, "12 to 128"),
        ("acme title partners 2026", "company"),
        ("titlecrm is my password", "company"),
        ("aaaaaaaaaaaaaaaaaaaa", "easy to guess"),
    ],
)
def test_weak_passwords_are_refused_with_a_reason(password: str, reason: str) -> None:
    found = weakness(password, ["Acme Title", "asha@acme.example"])
    assert found is not None
    assert reason in found


def test_a_long_passphrase_passes() -> None:
    assert weakness(STRONG, ["Acme Title", "asha@acme.example"]) is None


async def test_screening_refuses_weak_then_breached_and_says_whether_it_checked(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(Invalid) as weak:
        await screened("short one", [])
    assert weak.value.code == "auth.weak_password"
    assert await screened(STRONG, ["Acme Title"]) is True
    breach_range(monkeypatch, breached(STRONG))
    with pytest.raises(Invalid) as found:
        await screened(STRONG, [])
    assert (found.value.code, list(found.value.fields)) == ("auth.breached_password", ["password"])
    breach_range(monkeypatch, status=503)
    assert await screened(STRONG, []) is False
