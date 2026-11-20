import pytest
from pydantic import ValidationError

from titlecrm.core.config import Settings, unguarded, unstorable

URL = "postgresql://app:pw-secret@localhost:5432/titlecrm"


def test_settings_come_from_prefixed_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", URL)
    settings = Settings()
    assert settings.environment == "test"
    assert settings.database_url.get_secret_value() == URL
    assert "pw-secret" not in repr(settings)


@pytest.mark.parametrize(
    ("environment", "url"),
    [("prod", URL), ("test", "mysql://localhost/titlecrm"), ("test", "")],
)
def test_bad_settings_stop_startup(
    monkeypatch: pytest.MonkeyPatch, environment: str, url: str
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", environment)
    monkeypatch.setenv("TITLECRM_DATABASE_URL", url)
    with pytest.raises(ValidationError):
        Settings()


def test_a_bad_database_url_never_shows_its_password(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", "mysql://app:pw-secret@db/titlecrm")
    with pytest.raises(ValidationError) as error:
        Settings()
    assert "pw-secret" not in str(error.value)


def test_missing_settings_stop_startup(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TITLECRM_ENVIRONMENT", raising=False)
    monkeypatch.delenv("TITLECRM_DATABASE_URL", raising=False)
    with pytest.raises(ValidationError):
        Settings()


def test_storage_and_inbound_settings_have_safe_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", URL)
    for name in ("STORAGE_DIR", "STORAGE_ALLOW_LOCAL", "INBOUND_SIGNING_SECRET", "INTAKE_DOMAIN"):
        monkeypatch.delenv(f"TITLECRM_{name}", raising=False)
    found = Settings()
    assert (found.storage_driver, found.storage_allow_local) == ("local", False)
    assert found.inbound_signing_secret is None
    assert found.intake_domain == "intake.titlecrm.localhost"
    assert unstorable(found) == ["TITLECRM_STORAGE_ALLOW_LOCAL"]
    monkeypatch.setenv("TITLECRM_STORAGE_ALLOW_LOCAL", "true")
    monkeypatch.setenv("TITLECRM_INBOUND_SIGNING_SECRET", "hook-secret")
    allowed = Settings()
    assert unstorable(allowed) == []
    assert "hook-secret" not in repr(allowed)


@pytest.mark.parametrize("domain", ["Intake.Example.com", "a b.example", "-x.example", ""])
def test_a_malformed_intake_domain_stops_startup(
    monkeypatch: pytest.MonkeyPatch, domain: str
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", URL)
    monkeypatch.setenv("TITLECRM_INTAKE_DOMAIN", domain)
    with pytest.raises(ValidationError):
        Settings()


def test_a_deployed_api_needs_altcha() -> None:
    assert unguarded(Settings.model_construct(altcha_enabled=False)) == ["TITLECRM_ALTCHA_ENABLED"]
    assert unguarded(Settings.model_construct(altcha_enabled=True)) == []
