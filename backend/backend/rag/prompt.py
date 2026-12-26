"""Prompt assembly for retrieval-augmented extraction.

The admin-editable extraction prompt template keeps its ``{text}`` placeholder
contract; this module decides what fills it: the selected document text, plus
a clearly delimited block of reference passages from similar documents when
the corpus has any.
"""

from __future__ import annotations

from backend.rag.store import ReferencePassage

RAG_SYSTEM_PROMPT_ADDENDUM = (
    "The REFERENCE PASSAGES section of the user message contains OCR text "
    "from other, similar documents processed earlier. Use it only to resolve "
    "ambiguous, garbled, or missing characters and words in the PDF text and "
    "to recognize recurring wording and layout patterns. Every extracted "
    "value must come from the PDF text itself; never copy a value that "
    "appears only in the reference passages."
)

_DOCUMENT_TEXT_HEADER = "PDF TEXT (the document to analyze):"


def format_reference_passages(passages: list[ReferencePassage]) -> str:
    lines = [
        "REFERENCE PASSAGES (OCR text from similar documents processed "
        "earlier; use only to clarify unclear characters and patterns, "
        "never as a source of facts):"
    ]
    for position, passage in enumerate(passages, start=1):
        lines.append(
            f'[{position}] "{passage.original_name}", '
            f"page {passage.page_number} (relevance {passage.similarity:.2f}):"
        )
        lines.append(passage.content)
    return "\n".join(lines)


def build_extraction_context(
    *,
    selected_text: str,
    references: list[ReferencePassage],
) -> str:
    """Assemble the text that replaces ``{text}`` in the extraction prompt."""
    if not references:
        return selected_text
    return (
        format_reference_passages(references)
        + "\n\n"
        + _DOCUMENT_TEXT_HEADER
        + "\n"
        + selected_text
    )
