from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str | None = None
    test_database_url: str | None = None

    admin_api_token: str | None = None
    analyst_api_token: str | None = None

    groq_api_key: str | None = None
    groq_model: str = "openai/gpt-oss-20b"
    groq_timeout_seconds: float = 30.0

    cors_origins: str = (
        "http://localhost:3000,"
        "http://127.0.0.1:3000,"
        "https://sentinel-axon.vercel.app"
    )

    incident_min_score: int = 40
    cod_high_value_threshold: int = 5000
    sentinel_id_secret: str | None = None

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def _force_psycopg2(cls, v):
        if not v:
            return v

        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg2://" + v[len(prefix):]

        return v

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
