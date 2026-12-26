"""Select the most representative chunks when a document exceeds the prompt budget.

Today the pipeline truncates long documents to their first N characters, which
silently drops everything after that point. Instead, chunks are scored by
similarity to the document centroid (representativeness) minus a penalty for
redundancy with what is already selected (MMR-style diversity), so the prompt
covers the whole document within the same character budget.
"""

from __future__ import annotations

from backend.rag.chunking import TextChunk


def _normalize(vector: list[float]) -> list[float]:
    norm = sum(value * value for value in vector) ** 0.5
    if norm == 0:
        return list(vector)
    return [value / norm for value in vector]


def _dot(left: list[float], right: list[float]) -> float:
    return sum(a * b for a, b in zip(left, right))


def cosine_similarity(left: list[float], right: list[float]) -> float:
    """Cosine similarity for unit vectors (embeddings are already normalized)."""
    return _dot(_normalize(left), _normalize(right))


def select_representative_chunks(
    chunks: list[TextChunk],
    embeddings: list[list[float]],
    char_budget: int,
    *,
    diversity_weight: float = 0.3,
) -> list[TextChunk]:
    """Pick a budget-fitting subset that covers the document's content.

    Documents within the budget are returned unchanged. The result keeps
    reading order (page number, then chunk index) so the LLM sees a coherent
    document flow.
    """
    if not chunks or not embeddings:
        return []
    if len(chunks) != len(embeddings):
        raise ValueError("chunk and embedding counts differ")

    total_chars = sum(len(chunk.content) for chunk in chunks)
    if total_chars <= char_budget:
        return list(chunks)

    dimensions = len(embeddings[0])
    centroid = _normalize(
        [
            sum(embedding[i] for embedding in embeddings) / len(embeddings)
            for i in range(dimensions)
        ]
    )
    unit_embeddings = [_normalize(embedding) for embedding in embeddings]
    representativeness = [
        _dot(embedding, centroid) for embedding in unit_embeddings
    ]

    selected: list[int] = []
    selected_vectors: list[list[float]] = []
    remaining_budget = char_budget
    candidates = set(range(len(chunks)))

    while candidates:
        best_index: int | None = None
        best_score: float | None = None
        for index in candidates:
            if len(chunks[index].content) > remaining_budget:
                continue
            redundancy = max(
                (_dot(unit_embeddings[index], chosen) for chosen in selected_vectors),
                default=0.0,
            )
            score = representativeness[index] - diversity_weight * redundancy
            if best_score is None or score > best_score:
                best_score = score
                best_index = index
        if best_index is None:
            break
        selected.append(best_index)
        selected_vectors.append(unit_embeddings[best_index])
        remaining_budget -= len(chunks[best_index].content)
        candidates.remove(best_index)

    if not selected:
        # No single chunk fits the budget (pathologically large chunks);
        # keep the most representative one, truncated, so the LLM still
        # sees part of the document.
        best_index = max(
            range(len(chunks)),
            key=lambda index: representativeness[index],
        )
        source = chunks[best_index]
        return [
            TextChunk(
                page_number=source.page_number,
                chunk_index=source.chunk_index,
                content=source.content[:char_budget],
            )
        ]

    selected.sort(key=lambda index: (chunks[index].page_number, chunks[index].chunk_index))
    return [chunks[index] for index in selected]
