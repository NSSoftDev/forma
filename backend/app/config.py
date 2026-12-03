"""Runtime settings, read from environment variables (12-factor)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _list(value: str) -> list[str]:
    return [v.strip() for v in value.split(',') if v.strip()]


@dataclass(frozen=True)
class Settings:
    # SQLite by default; any SQLAlchemy URL works, e.g. postgresql+psycopg://forma:forma@db/forma
    database_url: str = field(default_factory=lambda: os.getenv('DATABASE_URL', 'sqlite:///./forma.db'))
    # HMAC key for JWT access tokens — must be set in production
    secret_key: str = field(default_factory=lambda: os.getenv('SECRET_KEY', ''))
    token_ttl_min: int = field(default_factory=lambda: int(os.getenv('TOKEN_TTL_MIN', str(60 * 24 * 7))))
    # IANA zone used to decide what "today" means for users without their own setting
    default_tz: str = field(default_factory=lambda: os.getenv('DEFAULT_TZ', 'Asia/Tashkent'))
    cors_origins: list[str] = field(default_factory=lambda: _list(os.getenv('CORS_ORIGINS', 'http://localhost:8081,http://localhost:19006')))
    # Create tables and the demo account on startup (handy for docker-compose and local dev)
    seed_demo: bool = field(default_factory=lambda: os.getenv('SEED_DEMO', '1') == '1')
    env: str = field(default_factory=lambda: os.getenv('APP_ENV', 'development'))

    def effective_secret(self) -> str:
        if self.secret_key:
            return self.secret_key
        if self.env == 'production':
            raise RuntimeError('SECRET_KEY must be set when APP_ENV=production')
        return 'dev-only-insecure-secret-change-me-in-production'


settings = Settings()
