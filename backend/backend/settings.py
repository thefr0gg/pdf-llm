"""
Centralized application settings, loaded from environment variables / .env.


file: backend/backend/settings.py
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        extra="ignore",
    )

    # Auth
    secret_key: str = "CHANGE_ME"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30
    bootstrap_admin_matricule: str = ""
    bootstrap_admin_password: str = ""

    # Database
    db_host: str = "localhost"
    db_port: int = 5432
    db_name: str = "webapp"
    db_user: str = "webapp"
    db_password: str = "webapp"
    db_connect_timeout: int = 5

    # CORS
    cors_origins: str = "http://localhost:5173"

    # Cookies
    cookie_secure: bool = False

    # PDF storage
    pdf_storage_dir: str = "data/pdfs"
    pdf_max_bytes: int = 25 * 1024 * 1024

    # Logging
    enable_file_logging: bool = False


settings = Settings()
