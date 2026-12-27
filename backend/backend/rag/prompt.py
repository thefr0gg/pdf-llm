"""Prompt assembly for retrieval-augmented extraction.

The admin-editable extraction prompt template keeps its ``{text}`` placeholder
contract; this module decides what fills it: the selected document text, plus
a clearly delimited block of records from similar documents when
the corpus has any.
"""

from __future__ import annotations

import re
import unicodedata

from backend.rag.store import ReferencePassage

RAG_SYSTEM_PROMPT_ADDENDUM = (
    "The REFERENCE RECORDS section of the user message contains data "
    "organised from other, similar documents processed earlier. Use it only "
    "to resolve ambiguous, garbled, or missing characters and words in the PDF "
    "text and to recognize recurring names, labels and formats. Every "
    "extracted value must come from the PDF text itself; never copy a value "
    "that appears only in the reference records."
)

_DOCUMENT_TEXT_HEADER = "PDF TEXT (the document to analyze):"


# The words that title the prompt's sections, however they are spaced or followed.
_SECTION_TITLES = re.compile(r"PDF\s*TEXT|REFERENCE\s*RECORDS", re.IGNORECASE)


def fold_disguises(value: str) -> str:
    """Turn look-alike forms into plain ones and drop invisible characters."""
    return "".join(
        char
        for char in unicodedata.normalize("NFKC", value)
        if unicodedata.category(char) != "Cf"
    )


def _neutralize(value: str) -> str:
    """Stop a record or a file name from posing as a section of the prompt.

    Folding can lengthen text, so the result is cut back to the size that was
    counted against the reference budget.
    """
    return _SECTION_TITLES.sub("[removed]", fold_disguises(value))[: len(value)]


def format_reference_passages(passages: list[ReferencePassage]) -> str:
    lines = [
        "REFERENCE RECORDS (data from similar documents processed earlier; "
        "use only to clarify unclear characters and patterns, never as a "
        "source of facts):"
    ]
    for position, passage in enumerate(passages, start=1):
        lines.append(
            f'[{position}] "{_neutralize(" ".join(passage.original_name.split()))}" '
            f"(relevance {passage.similarity:.2f}):"
        )
        lines.append(_neutralize(passage.content))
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
