"""
Centralized application settings, loaded from environment variables / .env.


file: backend/backend/settings.py
"""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field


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
    pdf_ocr_language: str = "en"

    # Hugging Face (for downloading GGUF models)
    # Get a token at https://huggingface.co/settings/tokens
    hf_token: str = ""

    # Hugging Face (for downloading GGUF models)
    # Get a token at https://huggingface.co/settings/tokens
    hf_token: str = ""

    # Local LLM
    llm_model_path: str = "models/Qwen3.5-4B"
    llm_model_name: str = "qwen3.5-4b"
    llm_max_memory_mb: int = 8192
    llm_config_path: str = "data/llm-config.json"
    llm_base_url: str = "http://llama:8080/v1"
    llm_timeout_seconds: int = 300
    llm_models_dir: str = str(Path(__file__).resolve().parents[2] / "models" / "gguf")
    llm_model_upload_max_gb: int = Field(default=24, ge=1)

    # Logging
    enable_file_logging: bool = False


settings = Settings()
