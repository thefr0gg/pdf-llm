"""Persistence and retrieval for the pgvector RAG corpus.

Vectors live in PostgreSQL (pgvector) next to the rest of the data. Each
document's chunks are replaced on every re-extraction and verification, so the
corpus always reflects its latest organised data (see :mod:`backend.rag.records`).
Retrieval uses cosine distance over an HNSW index and always excludes the PDF
currently being extracted. Records imported from another deployment
(:mod:`backend.rag.transfer`) are searched along with the corpus's own.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from backend.database.tables import PdfTextChunk
from backend.rag.chunking import TextChunk
from backend.settings import settings

# The deployment's own chunks and imported ones are ranked separately, so each
# can use its vector index; merge_candidates orders them together. An imported
# record is skipped for the file being extracted, and for a file whose own
# latest result has been reviewed here.
_RETRIEVE_SQL = text(
    """
    (SELECT c.id, c.pdf_id, c.page_number, c.content, p.original_name,
            1 - (c.embedding <=> CAST(:query AS vector)) AS similarity
     FROM pdf_text_chunks c
     JOIN uploaded_pdfs p ON p.id = c.pdf_id
     WHERE c.pdf_id <> :exclude_pdf_id
       AND c.embedding_model = :embedding_model
     ORDER BY c.embedding <=> CAST(:query AS vector)
     LIMIT :limit)
    UNION ALL
    (SELECT i.id, 'imported:' || i.content_sha256 AS pdf_id, 1 AS page_number,
            i.content, i.original_name,
            1 - (i.embedding <=> CAST(:query AS vector)) AS similarity
     FROM rag_imported_chunks i
     WHERE i.embedding_model = :embedding_model
       AND NOT EXISTS (
           SELECT 1 FROM uploaded_pdfs p
           WHERE p.id = :exclude_pdf_id AND p.content_sha256 = i.content_sha256
       )
       AND NOT EXISTS (
           SELECT 1 FROM uploaded_pdfs p
           JOIN pdf_extractions e ON e.pdf_id = p.id
           WHERE p.content_sha256 = i.content_sha256
             AND e.reviewed_at IS NOT NULL
             AND e.created_at = (
                 SELECT MAX(created_at) FROM pdf_extractions WHERE pdf_id = p.id
             )
       )
     ORDER BY i.embedding <=> CAST(:query AS vector)
     LIMIT :limit)
    """
)


def vector_literal(embedding: list[float]) -> str:
    """Render an embedding as a PostgreSQL vector literal."""
    return "[" + ",".join(f"{value:.6f}" for value in embedding) + "]"


@dataclass(frozen=True)
class ReferencePassage:
    """A retrieved chunk with the provenance needed to cite it."""

    pdf_id: str
    original_name: str
    page_number: int
    content: str
    similarity: float


def index_pdf_chunks(
    session_factory: sessionmaker,
    *,
    pdf_id: str,
    user_id: str,
    chunks: list[TextChunk],
    embeddings: list[list[float]],
    ocr_avg_confidence: float | None,
    model_name: str,
) -> int:
    """Replace the stored chunks for ``pdf_id`` with a fresh set.

    Returns the number of indexed chunks. The caller decides how failures
    surface; indexing problems must never fail an otherwise-successful
    extraction.
    """
    if len(chunks) != len(embeddings):
        raise ValueError("chunk and embedding counts differ")

    with session_factory() as db:
        db.query(PdfTextChunk).filter(PdfTextChunk.pdf_id == pdf_id).delete(
            synchronize_session=False
        )
        db.add_all(
            [
                PdfTextChunk(
                    pdf_id=pdf_id,
                    user_id=user_id,
                    page_number=chunk.page_number,
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    embedding=embedding,
                    ocr_avg_confidence=ocr_avg_confidence,
                    embedding_model=model_name,
                )
                for chunk, embedding in zip(chunks, embeddings, strict=True)
            ]
        )
        db.commit()
    return len(chunks)


def _fetch_candidates(
    db: Any,
    *,
    query_embedding: list[float],
    exclude_pdf_id: str,
    limit: int,
) -> list[dict[str, Any]]:
    rows = db.execute(
        _RETRIEVE_SQL,
        {
            "query": vector_literal(query_embedding),
            "exclude_pdf_id": exclude_pdf_id,
            "embedding_model": settings.rag_embedding_model,
            "limit": limit,
        },
    ).mappings()
    return [dict(row) for row in rows]


def merge_candidates(
    candidates: list[dict[str, Any]],
    *,
    top_k: int,
    min_similarity: float,
    max_per_pdf: int,
    char_budget: int,
) -> list[ReferencePassage]:
    """Dedupe, filter, and budget candidates from every query into one list.

    Multiple query vectors (one per representative chunk) each return their
    nearest neighbours; this merges them by chunk id, keeps the most similar
    passages, caps repetition per source document, and fits the overall
    character budget.
    """
    if top_k <= 0:
        return []

    by_id: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        chunk_id = str(candidate["id"])
        existing = by_id.get(chunk_id)
        if existing is None or float(candidate["similarity"]) > float(
            existing["similarity"]
        ):
            by_id[chunk_id] = candidate
    ranked = sorted(by_id.values(), key=lambda c: float(c["similarity"]), reverse=True)

    passages: list[ReferencePassage] = []
    per_pdf: dict[str, int] = {}
    used_chars = 0
    for candidate in ranked:
        if len(passages) >= top_k:
            break
        similarity = float(candidate["similarity"])
        if similarity < min_similarity:
            break  # ranked descending: everything after is less similar too
        content = str(candidate["content"])
        if used_chars + len(content) > char_budget and passages:
            # Keep scanning: a shorter, slightly less similar passage may fit.
            continue
        pdf_id = str(candidate["pdf_id"])
        if per_pdf.get(pdf_id, 0) >= max_per_pdf:
            continue
        per_pdf[pdf_id] = per_pdf.get(pdf_id, 0) + 1
        used_chars += len(content)
        passages.append(
            ReferencePassage(
                pdf_id=pdf_id,
                original_name=str(candidate["original_name"]),
                page_number=int(candidate["page_number"]),
                content=content,
                similarity=similarity,
            )
        )
    return passages


def retrieve_reference_passages(
    session_factory: sessionmaker,
    *,
    query_embeddings: list[list[float]],
    exclude_pdf_id: str,
) -> list[ReferencePassage]:
    """Find the most useful similar passages across the corpus."""
    if not query_embeddings:
        return []
    per_query_limit = max(settings.rag_reference_top_k * 2, 8)
    candidates: list[dict[str, Any]] = []
    with session_factory() as db:
        for query_embedding in query_embeddings:
            candidates.extend(
                _fetch_candidates(
                    db,
                    query_embedding=query_embedding,
                    exclude_pdf_id=exclude_pdf_id,
                    limit=per_query_limit,
                )
            )
    return merge_candidates(
        candidates,
        top_k=settings.rag_reference_top_k,
        min_similarity=settings.rag_reference_min_similarity,
        max_per_pdf=settings.rag_max_passages_per_pdf,
        char_budget=settings.rag_reference_char_budget,
    )
