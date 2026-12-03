from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All secrets come from environment variables / server-side secret store. Never from the frontend."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_ENV: str = "development"  # development | production
    DATABASE_URL: str = "sqlite:///./epiwatch.db"
    AUTO_CREATE_TABLES: bool = True  # production: run the app.migrate module
    SECRET_KEY: str = "dev-only-change-me"
    SESSION_MINUTES: int = 30
    COOKIE_SECURE: bool = True
    CORS_ORIGINS: str = ""

    DISTRICT: str = "Segamat"
    DISTRICT_BBOX: str = "2.05,102.45,2.85,103.40"  # minLat,minLng,maxLat,maxLng (WGS84)
    TIMEZONE: str = "Asia/Kuala_Lumpur"

    # Data source: A = official API, B = approved read-only automation, C = manual import only, D = demo (synthetic)
    DATA_SOURCE_MODE: str = "D"
    SCHEDULER_ENABLED: bool = True
    SYNC_CRONS: str = "0 8 * * *;0 13 * * *;0 17 * * *;30 23 * * *"
    SYNC_LOCK_MINUTES: int = 30
    SYNC_RETRY_MINUTES: int = 15
    SYNC_MAX_RETRIES: int = 1
    SYNC_RECONCILE_DAYS: int = 3
    STALE_AFTER_HOURS: int = 9

    ENOTIFIKASI_URL: str = ""
    ENOTIFIKASI_USERNAME: str = ""
    ENOTIFIKASI_PASSWORD: str = ""
    ENOTIFIKASI_INTEGRATION_ENABLED: bool = False
    ENOTIFIKASI_APPROVAL_REF: str = ""  # written approval reference from the eNotifikasi administrator (Mode B)
    ENOTIFIKASI_API_BASE_URL: str = ""  # Mode A — only after official confirmation
    ENOTIFIKASI_API_TOKEN: str = ""
    ENOTIFIKASI_API_NOTIFICATIONS_PATH: str = ""  # never guessed; supplied by the system administrator
    ENOTIFIKASI_SELECTORS_FILE: str = ""  # Mode B — verified page selectors (JSON)
    ENOTIFIKASI_FIELD_MAP_FILE: str = ""  # EpiWatch field -> exact source column name (JSON)
    ENOTIFIKASI_LOCKOUT_HOURS: int = 24

    GEOCODER_URL: str = ""  # ArcGIS Enterprise / internal locator .../GeocodeServer
    GEOCODER_EXTERNAL_ALLOWED: bool = False
    GEOCODER_MIN_SCORE: float = 80.0

    LOGIN_MAX_ATTEMPTS: int = 5
    LOGIN_LOCK_MINUTES: int = 15
    REQUIRE_MFA_ROLES: str = "epid,cdc_mo,sysadmin"

    @property
    def bbox(self) -> tuple[float, float, float, float]:
        a = [float(x) for x in self.DISTRICT_BBOX.split(",")]
        return a[0], a[1], a[2], a[3]

    @property
    def is_production(self) -> bool:
        return self.APP_ENV == "production"


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.is_production and (s.SECRET_KEY.startswith("dev-") or len(s.SECRET_KEY) < 32):
        raise RuntimeError("SECRET_KEY must be a strong secret (>=32 chars) in production")
    return s
