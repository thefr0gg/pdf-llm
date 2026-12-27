"""High-level RAG preparation for a single extraction.

``prepare_rag_context`` runs synchronously (call it through
``run_in_threadpool``): it chunks the document's OCR text, embeds every chunk
once (the embeddings are reused for retrieval queries and later indexing) and
retrieves similar passages from the pgvector corpus, querying first with the
chunks where OCR was least certain.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from time import perf_counter

from sqlalchemy.orm import sessionmaker

from backend.logger import logger
from backend.rag.chunking import TextChunk, build_index_chunks
from backend.rag.embeddings import embed_texts
from backend.rag.store import ReferencePassage, retrieve_reference_passages
from backend.settings import settings


@dataclass(frozen=True)
class RagExtractionContext:
    """Everything the extraction route needs from a RAG preparation run."""

    references: list[ReferencePassage]
    chunks: list[TextChunk]
    embeddings: list[list[float]]
    timings: dict[str, float] = field(default_factory=dict)


def prepare_rag_context(
    session_factory: sessionmaker,
    *,
    pages: list[dict],
    exclude_pdf_id: str,
) -> RagExtractionContext | None:
    """Build the retrieval-augmented context for the given OCR pages.

    Returns ``None`` when there is nothing to retrieve from (for example an
    empty OCR result); the caller falls back to plain truncated text.
    """
    chunking_started = perf_counter()
    chunks = build_index_chunks(
        pages,
        chunk_size=settings.rag_chunk_size,
        overlap=settings.rag_chunk_overlap,
        max_chunks=settings.rag_index_max_chunks,
    )
    if not chunks:
        return None

    embedding_started = perf_counter()
    embeddings = embed_texts([chunk.content for chunk in chunks])

    uncertain = [
        line for page in pages for line in page.get("low_confidence") or []
    ]
    # Stable sort: with no uncertain text the first chunks are used.
    by_uncertainty = sorted(
        range(len(chunks)),
        key=lambda position: -sum(
            line in chunks[position].content for line in uncertain
        ),
    )
    query_embeddings = [
        embeddings[position]
        for position in by_uncertainty[: settings.rag_reference_queries]
    ]

    retrieval_started = perf_counter()
    references = retrieve_reference_passages(
        session_factory,
        query_embeddings=query_embeddings,
        exclude_pdf_id=exclude_pdf_id,
    )

    context = RagExtractionContext(
        references=references,
        chunks=chunks,
        embeddings=embeddings,
        timings={
            "chunking": embedding_started - chunking_started,
            "embedding": retrieval_started - embedding_started,
            "retrieval": perf_counter() - retrieval_started,
        },
    )
    logger.info(
        "RAG context prepared: chunks=%d references=%d "
        "embedding=%.2fs retrieval=%.2fs",
        len(chunks),
        len(references),
        context.timings["embedding"],
        context.timings["retrieval"],
    )
    return context
