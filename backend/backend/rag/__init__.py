"""Retrieval-augmented extraction for PDFs.

Public API used by the PDF routes:

* :func:`prepare_rag_context` — chunk, embed, and retrieve for one
  extraction (run in a threadpool).
* :func:`build_extraction_context` — assemble the ``{text}`` replacement.
* :func:`RAG_SYSTEM_PROMPT_ADDENDUM` — extra system prompt guidance used when
  reference passages are present.
* :func:`index_pdf_chunks` — persist the document's fresh chunks after a
  successful extraction.
* :func:`warmup_embedding_model` — pre-download/load the embedding model.
"""

from backend.rag.chunking import TextChunk, build_index_chunks
from backend.rag.embeddings import (
    embed_texts,
    embedding_model_name,
    warmup_embedding_model,
)
from backend.rag.pipeline import RagExtractionContext, prepare_rag_context
from backend.rag.prompt import (
    RAG_SYSTEM_PROMPT_ADDENDUM,
    build_extraction_context,
)
from backend.rag.records import (
    drop_copied_values,
    index_record,
    restore_printed_amounts,
)
from backend.rag.store import (
    ReferencePassage,
    index_pdf_chunks,
    retrieve_reference_passages,
)

__all__ = [
    "TextChunk",
    "RagExtractionContext",
    "ReferencePassage",
    "RAG_SYSTEM_PROMPT_ADDENDUM",
    "build_index_chunks",
    "build_extraction_context",
    "embedding_model_name",
    "embed_texts",
    "index_pdf_chunks",
    "drop_copied_values",
    "index_record",
    "restore_printed_amounts",
    "prepare_rag_context",
    "retrieve_reference_passages",
    "warmup_embedding_model",
]
