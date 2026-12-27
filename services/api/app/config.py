import secrets
from pathlib import Path
from typing import Annotated, List
from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_BASE_DIR = Path(__file__).resolve().parent.parent
_DEFAULT_DB_FILE = str(_BASE_DIR / "krishilink.db").replace("\\", "/")
_LOCAL_KEY_FILE = _BASE_DIR / ".local-secret-key"
MIN_SECRET_KEY = 32


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    APP_NAME: str = "KrishiLink API"
    APP_VERSION: str = "0.1.0"
    API_V1_PREFIX: str = "/api/v1"

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug(cls, v):
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.lower() in ("true", "1", "yes", "debug", "dev")
        return bool(v)

    # Security
    SECRET_KEY: str = ""  # signs logins. Empty in development: a random one is made for this computer
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # Database
    DATABASE_URL: str = f"sqlite+pysqlite:///{_DEFAULT_DB_FILE}"
    TEST_DATABASE_URL: str = "sqlite+pysqlite:///:memory:"
    DB_ECHO: bool = False

    # The built website, when the API serves it too. Empty: the website runs by itself
    WEB_DIR: str = ""

    # Sample data only: the password of the admin and the hub staff. Empty: the same as every sample login
    STAFF_PASSWORD: str = ""

    # CORS
    ALLOWED_ORIGINS: Annotated[List[str], NoDecode] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def parse_allowed_origins(cls, v):
        if isinstance(v, str):
            stripped = v.strip()
            if stripped.startswith("["):
                import json
                return json.loads(stripped)
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        return v

    # Telecom / OTP
    MOCK_OTP: bool = False
    MOCK_OTP_CODE: str = "123456"
    OTP_EXPIRY_SECONDS: int = 300
    OTP_MAX_ATTEMPTS: int = 5          # per request_id before lockout
    OTP_RATE_LIMIT_WINDOW_S: int = 60  # cooldown window in seconds

    # Demo login (ONLY respected when ENVIRONMENT=development AND DEMO_LOGIN_ENABLED=true)
    ENABLE_DEMO_MODE: bool = False

    # Business rules defaults
    DEFAULT_FARMER_THRESHOLD_KG: float = 20.0
    LISTING_CUTOFF_HOUR_IST: int = 18
    ORDER_CUTOFF_HOUR_IST: int = 20
    WEIGHT_VARIANCE_TOLERANCE_PCT: float = 2.0
    ARRIVAL_GEOFENCE_METERS: float = 150.0

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )

    @property
    def is_development(self) -> bool:
        return self.ENVIRONMENT.lower() in ("development", "dev", "local")

    @property
    def has_sample_data(self) -> bool:
        """This computer, or an online copy with invented people only (ENVIRONMENT=sample)."""
        return self.is_development or self.ENVIRONMENT.lower() == "sample"

    @property
    def demo_login_allowed(self) -> bool:
        """Demo login is ONLY allowed in development mode and when explicitly enabled."""
        return self.is_development and self.ENABLE_DEMO_MODE

    @property
    def using_insecure_secret(self) -> bool:
        """Too short, or the old key that anyone can read in the public code."""
        return len(self.SECRET_KEY) < MIN_SECRET_KEY or self.SECRET_KEY.startswith("development-insecure")


def _local_secret_key() -> str:
    """A random key for this computer, made once. Git ignores the file."""
    try:
        with open(_LOCAL_KEY_FILE, "x", encoding="utf-8") as file:
            file.write(secrets.token_urlsafe(48))
        _LOCAL_KEY_FILE.chmod(0o600)
    except FileExistsError:
        pass
    return _LOCAL_KEY_FILE.read_text(encoding="utf-8").strip()


settings = Settings()

if settings.is_development and settings.using_insecure_secret:
    settings.SECRET_KEY = _local_secret_key()
if settings.using_insecure_secret:
    raise RuntimeError(
        f"FATAL: set SECRET_KEY to a random text of at least {MIN_SECRET_KEY} characters. "
        "See services/api/.env.example."
    )
