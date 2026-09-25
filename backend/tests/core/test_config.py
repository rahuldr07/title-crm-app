import pytest
from pydantic import ValidationError

from titlecrm.core.config import Settings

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
