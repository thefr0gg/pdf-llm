"""
Centralized application settings, loaded from environment variables / .env.


file: backend/backend/settings.py
"""

from pathlib import Path
from typing import Literal

from pydantic import Field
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
    pdf_ocr_language: str = "fr"
    # auto: the GPU when PaddlePaddle was built for CUDA and finds one.
    ocr_device: Literal["auto", "gpu", "cpu"] = "auto"
    # Bounds on the work one document can cause.
    pdf_max_pages: int = Field(default=50, ge=1)
    # Pixels of one page rendered at 200 dpi; A1 paper is about 31 million.
    pdf_max_page_pixels: int = Field(default=50_000_000, ge=1_000_000)
    llm_max_document_parts: int = Field(default=20, ge=1)
    # OCR lines scored below this are marked as uncertain for the LLM.
    ocr_low_confidence: float = Field(default=0.85, ge=0.0, le=1.0)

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

    # RAG (retrieval-augmented extraction)
    rag_enabled: bool = True
    rag_embedding_model: str = "intfloat/multilingual-e5-small"
    rag_embedding_dimensions: int = 384
    rag_device: str = "cpu"
    rag_chunk_size: int = Field(default=900, ge=200)
    rag_chunk_overlap: int = Field(default=150, ge=0)
    rag_index_max_chunks: int = Field(default=400, ge=10)
    # Characters of document text per LLM call; longer documents are split.
    rag_document_char_budget: int = Field(default=12000, ge=2000)
    # Cross-document reference passages retrieved from the pgvector corpus.
    rag_reference_top_k: int = Field(default=6, ge=0)
    rag_reference_queries: int = Field(default=4, ge=1)
    rag_reference_min_similarity: float = Field(default=0.85, ge=0.0, le=1.0)
    rag_reference_char_budget: int = Field(default=4000, ge=0)
    rag_max_passages_per_pdf: int = Field(default=2, ge=1)

    # Logging
    enable_file_logging: bool = False


settings = Settings()
