import base64
from functools import cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import AfterValidator, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


def _postgres(url: SecretStr) -> SecretStr:
    if not url.get_secret_value().startswith("postgresql://"):
        raise ValueError("must start with postgresql://")
    return url


def _webhook_secret(secret: SecretStr) -> SecretStr:
    prefix, payload = "whsec_", secret.get_secret_value().removeprefix("whsec_")
    try:
        decoded = base64.b64decode(payload, validate=True)
    except ValueError:
        decoded = b""
    if not secret.get_secret_value().startswith(prefix) or not decoded:
        raise ValueError("must be whsec_ followed by a base64 key")
    return secret


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TITLECRM_", frozen=True, hide_input_in_errors=True
    )

    environment: Literal["development", "test", "staging", "production"]
    database_url: Annotated[SecretStr, AfterValidator(_postgres)]
    listen_database_url: Annotated[SecretStr, AfterValidator(_postgres)] | None = None
    sentry_dsn: SecretStr | None = None
    master_keyset: SecretStr | None = None
    session_secret: SecretStr | None = None
    password_pepper: SecretStr | None = None
    allowed_origins: list[str] = []
    passkey_rp_id: str | None = None
    app_base_url: str = "http://localhost:5173"
    email_from: str | None = None
    resend_api_key: SecretStr | None = None
    smtp_url: str | None = None
    forwarded_allow_ips: str | None = Field(default=None, validation_alias="FORWARDED_ALLOW_IPS")
    altcha_enabled: bool = False
    altcha_after_failures: Annotated[int, Field(ge=0, le=1000)] = 3
    altcha_cost: Annotated[int, Field(ge=1, le=1_000_000)] = 1000
    altcha_ttl_seconds: Annotated[int, Field(ge=10, le=3600)] = 300
    storage_driver: Literal["local"] = "local"
    storage_dir: Path = Path("var/storage")
    storage_allow_local: bool = False
    inbound_signing_secret: SecretStr | None = None
    resend_webhook_secret: Annotated[SecretStr, AfterValidator(_webhook_secret)] | None = None
    intake_domain: Annotated[str, Field(pattern=r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")] = (
        "intake.titlecrm.localhost"
    )
    pdf_read_seconds: Annotated[int, Field(gt=0)] = 60
    pdf_read_memory_mb: Annotated[int, Field(gt=0)] = 1024
    pdf_max_pages: Annotated[int, Field(gt=0)] = 30
    anthropic_api_key: SecretStr | None = None
    intake_model: str = "claude-sonnet-5-5"

    @property
    def listen_url(self) -> str:
        return (self.listen_database_url or self.database_url).get_secret_value()

    @property
    def deployed(self) -> bool:
        return self.environment in {"staging", "production"}


class MigrationSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TITLECRM_", frozen=True, hide_input_in_errors=True
    )

    owner_database_url: Annotated[SecretStr, AfterValidator(_postgres)]


@cache
def settings() -> Settings:
    return Settings()


def unsendable(found: Settings) -> list[str]:
    return [
        name
        for name, value in (
            ("TITLECRM_EMAIL_FROM", found.email_from),
            ("TITLECRM_RESEND_API_KEY", found.resend_api_key),
        )
        if value is None
    ]


def unguarded(found: Settings) -> list[str]:
    return [] if found.altcha_enabled else ["TITLECRM_ALTCHA_ENABLED"]


def unstorable(found: Settings) -> list[str]:
    local = found.storage_driver == "local" and not found.storage_allow_local
    return ["TITLECRM_STORAGE_ALLOW_LOCAL"] if local else []
