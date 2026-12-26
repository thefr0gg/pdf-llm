"""Chunk OCR text for embedding-based retrieval.

Chunks keep page provenance so retrieved passages can cite their source page,
and never span pages: a passage about page 7 of an invoice really was on
page 7 of that invoice.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass

_PARAGRAPH_PATTERN = re.compile(r"\n\s*\n")

# Bound the chunk-widening retries in build_index_chunks. A document with
# more non-empty pages than ``max_chunks`` cannot go below one chunk per
# page, so widening stops being useful quickly.
_MAX_WIDEN_ATTEMPTS = 6


@dataclass(frozen=True)
class TextChunk:
    """A slice of OCR text with page provenance and a stable global index."""

    page_number: int
    chunk_index: int
    content: str


def _hard_split(text: str, chunk_size: int, overlap: int) -> list[str]:
    """Split an oversized block into overlapping windows on word boundaries.

    The next window always starts at or before the end of the emitted one, so
    no content between word-boundary cuts is ever lost; the small overlap
    keeps split words and sentences in context for embedding.
    """
    parts: list[str] = []
    start = 0
    total = len(text)
    effective_overlap = min(overlap, chunk_size - 1)
    while start < total:
        end = min(start + chunk_size, total)
        window = text[start:end]
        if end < total:
            space = window.rfind(" ")
            if space >= chunk_size // 2:
                # Prefer ending on a word boundary when one is nearby.
                window = window[:space]
                end = start + space
        window = window.strip()
        if window:
            parts.append(window)
        if end >= total:
            break
        start = max(end - effective_overlap, start + 1)
    return parts


def _split_segments(text: str, chunk_size: int, overlap: int) -> list[str]:
    """Break page text into segments no longer than ``chunk_size``."""
    segments: list[str] = []
    for paragraph in _PARAGRAPH_PATTERN.split(text):
        paragraph = paragraph.strip()
        if not paragraph:
            continue
        if len(paragraph) <= chunk_size:
            segments.append(paragraph)
        else:
            segments.extend(_hard_split(paragraph, chunk_size, overlap))
    return segments


def chunk_page_text(text: str, *, chunk_size: int, overlap: int) -> list[str]:
    """Pack a page's segments into chunks of at most ``chunk_size`` characters."""
    chunks: list[str] = []
    current = ""
    for segment in _split_segments(text, chunk_size, overlap):
        if not current:
            current = segment
        elif len(current) + 1 + len(segment) <= chunk_size:
            current = f"{current}\n{segment}"
        else:
            chunks.append(current)
            current = segment
    if current:
        chunks.append(current)
    return chunks


def chunk_pages(
    pages: list[dict],
    *,
    chunk_size: int,
    overlap: int,
) -> list[TextChunk]:
    """Chunk per-page OCR data, keeping page numbers as provenance.

    ``pages`` items follow the OCR pipeline shape: ``{"page": int, "text": str}``.
    Empty pages produce no chunks; page order and chunk_index are both stable
    and sequential across the document.
    """
    chunks: list[TextChunk] = []
    index = 0
    for page in sorted(pages, key=lambda item: int(item["page"])):
        text = str(page.get("text") or "").strip()
        if not text:
            continue
        page_number = int(page["page"])
        for content in chunk_page_text(text, chunk_size=chunk_size, overlap=overlap):
            chunks.append(
                TextChunk(page_number=page_number, chunk_index=index, content=content)
            )
            index += 1
    return chunks


def build_index_chunks(
    pages: list[dict],
    *,
    chunk_size: int,
    overlap: int,
    max_chunks: int,
) -> list[TextChunk]:
    """Chunk a document for indexing, widening chunks if the count explodes.

    Huge documents would otherwise produce thousands of tiny chunks (and
    embedding work grows linearly with them). Widening the chunk size keeps
    all content while roughly halving the chunk count per attempt. Documents
    with more non-empty pages than ``max_chunks`` keep one chunk per page.
    """
    chunks = chunk_pages(pages, chunk_size=chunk_size, overlap=overlap)
    if max_chunks <= 0 or len(chunks) <= max_chunks:
        return chunks

    scale = 1
    for _ in range(_MAX_WIDEN_ATTEMPTS):
        scale *= 2
        widened = chunk_pages(
            pages,
            chunk_size=chunk_size * scale,
            overlap=overlap,
        )
        chunks = widened
        if len(chunks) <= max_chunks:
            break
    return chunks
