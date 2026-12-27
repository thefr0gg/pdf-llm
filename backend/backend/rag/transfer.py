"""Carry verified records from one deployment's corpus to another's.

A file holds record text, not vectors: the receiving side embeds it with its
own model. Imported records are kept apart from the deployment's own, so
removing them restores what was there before.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.orm import sessionmaker

from backend.database.tables import PdfExtraction, RagImportedChunk, UploadedPdf
from backend.llm.extraction_schema import LLMExtractionData
from backend.rag.chunking import chunk_page_text
from backend.rag.embeddings import embed_texts, embedding_model_name
from backend.rag.records import render_record
from backend.route_models.rag import (
    EXPORT_FORMAT,
    MAX_RECORD_CHARS,
    MAX_RECORDS,
    RagExportFile,
    RagImportedSummary,
    RagImportResponse,
    RagRecord,
)
from backend.settings import settings

# How many hashes go into one IN (...) clause.
_BATCH = 500


def export_records(session_factory: sessionmaker) -> RagExportFile:
    """One record per file whose latest extraction has been reviewed."""
    records: dict[str, RagRecord] = {}
    skipped = 0
    with session_factory() as db:
        latest = db.query(
            PdfExtraction.pdf_id,
            PdfExtraction.corrected_analysis,
            PdfExtraction.reviewed_at,
            func.row_number()
            .over(
                partition_by=PdfExtraction.pdf_id,
                order_by=(PdfExtraction.created_at.desc(), PdfExtraction.id.desc()),
            )
            .label("position"),
        ).subquery()
        rows = (
            db.query(
                UploadedPdf.content_sha256,
                UploadedPdf.original_name,
                latest.c.corrected_analysis,
            )
            .join(latest, latest.c.pdf_id == UploadedPdf.id)
            .filter(latest.c.position == 1, latest.c.reviewed_at.is_not(None))
            # When two users uploaded the same file, the latest review wins.
            .order_by(latest.c.reviewed_at.desc())
        )
        for sha256, name, corrected in rows:
            if sha256 in records:
                continue
            try:
                analysis = LLMExtractionData.model_validate_json(corrected)
                record = render_record(analysis, [], verified=True)
                if record is None:
                    continue
                if len(records) >= MAX_RECORDS or len(record) > MAX_RECORD_CHARS:
                    raise ValueError("too large for an export file")
                records[sha256] = RagRecord(sha256=sha256, name=name, record=record)
            except ValueError:  # unreadable result, no file hash, or too large
                skipped += 1
    return RagExportFile(
        format=EXPORT_FORMAT,
        version=1,
        exported_at=datetime.now(timezone.utc),
        skipped=skipped,
        records=list(records.values()),
    )


# The titles of the extraction prompt's sections (see :mod:`backend.rag.prompt`).
_SECTION_TITLES = re.compile(r"PDF TEXT \(|REFERENCE RECORDS", re.IGNORECASE)


def _clean(value: str) -> str:
    """Drop control characters, keeping the line breaks between facts, and stop
    an edited file from opening a prompt section of its own."""
    value = re.sub(r"[\x00-\x09\x0b-\x1f\x7f]", " ", value)
    lines = (" ".join(line.split()) for line in value.splitlines())
    return _SECTION_TITLES.sub("[removed]", "\n".join(lines))


def import_records(
    session_factory: sessionmaker, export: RagExportFile
) -> RagImportResponse:
    """Add the file's records, replacing earlier imports of the same documents.

    Everything is embedded before anything is written, and written in one
    transaction, so a failure changes nothing.
    """
    chunks: list[tuple[str, str, int, str]] = []
    for record in export.records:
        name = " ".join(_clean(record.name).split()) or record.sha256[:12]
        contents = chunk_page_text(
            _clean(record.record),
            chunk_size=settings.rag_chunk_size,
            overlap=settings.rag_chunk_overlap,
        )[: settings.rag_index_max_chunks]
        chunks.extend(
            (record.sha256, name, index, content)
            for index, content in enumerate(contents)
        )
    embeddings = embed_texts([content for *_, content in chunks])
    model_name = embedding_model_name()
    hashes = [record.sha256 for record in export.records]

    replaced = 0
    with session_factory() as db:
        for start in range(0, len(hashes), _BATCH):
            existing = db.query(RagImportedChunk).filter(
                RagImportedChunk.content_sha256.in_(hashes[start : start + _BATCH])
            )
            replaced += existing.with_entities(
                RagImportedChunk.content_sha256
            ).distinct().count()
            existing.delete(synchronize_session=False)
        db.add_all(
            RagImportedChunk(
                content_sha256=sha256,
                original_name=name,
                chunk_index=index,
                content=content,
                embedding=embedding,
                embedding_model=model_name,
            )
            for (sha256, name, index, content), embedding in zip(chunks, embeddings)
        )
        db.commit()
    return RagImportResponse(added=len(hashes) - replaced, replaced=replaced)


def imported_summary(session_factory: sessionmaker) -> RagImportedSummary:
    with session_factory() as db:
        documents, last = db.query(
            func.count(func.distinct(RagImportedChunk.content_sha256)),
            func.max(RagImportedChunk.imported_at),
        ).one()
    return RagImportedSummary(documents=documents, last_imported_at=last)


def remove_imported(session_factory: sessionmaker) -> None:
    with session_factory() as db:
        db.query(RagImportedChunk).delete(synchronize_session=False)
        db.commit()
