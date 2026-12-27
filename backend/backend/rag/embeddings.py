"""Lazy in-process embedding model for RAG retrieval.

The model loads on first use (mirroring the PaddleOCR pattern) because
importing transformers/torch and downloading weights would otherwise slow
every startup. Vectors are normalized so cosine similarity reduces to a dot
product and pgvector's cosine distance operators work directly.
"""

from __future__ import annotations

from threading import Lock

from backend.logger import logger
from backend.settings import settings

_model = None
_model_key: tuple[str, str] | None = None
_lock = Lock()


def get_embedding_model():
    """Return the shared SentenceTransformer, loading it on first use."""
    global _model, _model_key
    key = (settings.rag_embedding_model, settings.rag_device)
    with _lock:
        if _model is None or _model_key != key:
            from sentence_transformers import SentenceTransformer

            logger.info(
                "RAG embedding model loading: model=%s device=%s",
                settings.rag_embedding_model,
                settings.rag_device,
            )
            model = SentenceTransformer(
                settings.rag_embedding_model,
                device=settings.rag_device,
            )
            dimensions = int(model.get_sentence_embedding_dimension())
            if dimensions != settings.rag_embedding_dimensions:
                raise RuntimeError(
                    f"Embedding model '{settings.rag_embedding_model}' produces "
                    f"{dimensions}-dimensional vectors but RAG_EMBEDDING_DIMENSIONS "
                    f"is {settings.rag_embedding_dimensions}. Align the setting "
                    "with the model (and rebuild the corpus) before extracting."
                )
            _model = model
            _model_key = key
    return _model


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Embed texts into normalized unit vectors, preserving input order."""
    if not texts:
        return []
    model = get_embedding_model()
    # E5 models expect a task prefix. Chunks are compared with chunks (a
    # symmetric task), for which "query: " is used on both sides.
    prefix = "query: " if "e5" in settings.rag_embedding_model.lower() else ""
    embeddings = model.encode(
        [f"{prefix}{text}" for text in texts],
        batch_size=32,
        normalize_embeddings=True,
        show_progress_bar=False,
    )
    return [[float(value) for value in embedding] for embedding in embeddings]


def embedding_model_name() -> str:
    """Identifier recorded alongside indexed chunks."""
    return settings.rag_embedding_model


def warmup_embedding_model() -> None:
    """Load and exercise the model so the first extraction does not pay for it."""
    embed_texts(["Échauffement du modèle d'embeddings."])
    logger.info(
        "RAG embedding model warmup completed: model=%s device=%s",
        settings.rag_embedding_model,
        settings.rag_device,
    )
