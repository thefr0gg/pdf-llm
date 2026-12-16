from typing import Literal

from pydantic import BaseModel, Field

from backend.llm.config import DEFAULT_EXTRACTION_PROMPT


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ChatCompletionRequest(BaseModel):
    model: str | None = None
    messages: list[ChatMessage]
    temperature: float = Field(default=0.7, ge=0, le=2)
    top_p: float = Field(default=0.9, gt=0, le=1)
    max_tokens: int = Field(default=1024, ge=1, le=8192)
    stream: bool = False


class LLMConfigRequest(BaseModel):
    model_path: str = Field(min_length=1, max_length=1024)
    model_name: str = Field(min_length=1, max_length=255)
    max_memory_mb: int = Field(default=8192, ge=256, le=1048576)
    ocr_language: str = Field(default="fr", min_length=2, max_length=10)
    extraction_prompt: str = Field(default=DEFAULT_EXTRACTION_PROMPT)
    max_pdf_files_per_upload: int = Field(default=10, ge=1, le=100)


class InstalledModelsResponse(BaseModel):
    models: list[str]


class UploadedModelFile(BaseModel):
    filename: str
    path: str
    size_bytes: int


class UploadedModelsResponse(BaseModel):
    files: list[UploadedModelFile]


class CompletionRequest(BaseModel):
    model: str | None = None
    prompt: str
    temperature: float = Field(default=0.7, ge=0, le=2)
    top_p: float = Field(default=0.9, gt=0, le=1)
    max_tokens: int = Field(default=1024, ge=1, le=8192)
