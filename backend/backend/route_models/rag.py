"""The file that carries RAG records from one deployment to another."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

EXPORT_FORMAT = "pdf-llm-rag"
MAX_RECORDS = 20_000
MAX_RECORD_CHARS = 100_000


class RagRecord(BaseModel):
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    name: str = Field(min_length=1, max_length=255)
    record: str = Field(min_length=1, max_length=MAX_RECORD_CHARS)


class RagExportFile(BaseModel):
    format: Literal["pdf-llm-rag"]
    version: Literal[1]
    exported_at: datetime
    # Verified documents that could not be included.
    skipped: int = 0
    records: list[RagRecord] = Field(max_length=MAX_RECORDS)

    @field_validator("records")
    @classmethod
    def one_record_per_document(cls, records: list[RagRecord]) -> list[RagRecord]:
        if len({record.sha256 for record in records}) != len(records):
            raise ValueError("the same document appears twice")
        return records


class RagImportResponse(BaseModel):
    added: int
    replaced: int


class RagImportedSummary(BaseModel):
    documents: int
    last_imported_at: datetime | None = None
