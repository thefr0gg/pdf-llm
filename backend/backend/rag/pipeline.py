"""High-level RAG preparation for a single extraction.

``prepare_rag_context`` runs synchronously (call it through
``run_in_threadpool``): it chunks the document's OCR text, embeds every chunk
once (the embeddings are reused for selection, retrieval queries, and later
indexing), selects the most representative text within the prompt budget, and
retrieves similar passages from the pgvector corpus.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from time import perf_counter

from sqlalchemy.orm import sessionmaker

from backend.logger import logger
from backend.rag.chunking import TextChunk, build_index_chunks
from backend.rag.embeddings import embed_texts
from backend.rag.selection import select_representative_chunks
from backend.rag.store import ReferencePassage, retrieve_reference_passages
from backend.settings import settings


@dataclass(frozen=True)
class RagExtractionContext:
    """Everything the extraction route needs from a RAG preparation run."""

    selected_text: str
    references: list[ReferencePassage]
    chunks: list[TextChunk]
    embeddings: list[list[float]]
    document_chars: int = 0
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
    selection_started = perf_counter()

    selected = select_representative_chunks(
        chunks,
        embeddings,
        settings.rag_document_char_budget,
    )
    selected_text = "\n\n".join(chunk.content for chunk in selected)

    index_by_chunk_index = {chunk.chunk_index: position for position, chunk in enumerate(chunks)}
    query_embeddings = [
        embeddings[index_by_chunk_index[chunk.chunk_index]]
        for chunk in selected[: settings.rag_reference_queries]
        if chunk.chunk_index in index_by_chunk_index
    ]

    retrieval_started = perf_counter()
    references = retrieve_reference_passages(
        session_factory,
        query_embeddings=query_embeddings,
        exclude_pdf_id=exclude_pdf_id,
    )

    document_chars = sum(len(chunk.content) for chunk in selected)
    context = RagExtractionContext(
        selected_text=selected_text,
        references=references,
        chunks=chunks,
        embeddings=embeddings,
        document_chars=document_chars,
        timings={
            "chunking": embedding_started - chunking_started,
            "embedding": selection_started - embedding_started,
            "selection": retrieval_started - selection_started,
            "retrieval": perf_counter() - retrieval_started,
        },
    )
    logger.info(
        "RAG context prepared: chunks=%d selected_chars=%d references=%d "
        "embedding=%.2fs retrieval=%.2fs",
        len(chunks),
        document_chars,
        len(references),
        context.timings["embedding"],
        context.timings["retrieval"],
    )
    return context
