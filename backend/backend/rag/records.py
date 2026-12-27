"""What the RAG corpus stores: a document's organised data, never its OCR text.

Until a reviewer has verified a document, the summary and any value the OCR
cannot vouch for are left out, so a misreading or a guess is not passed on to later documents. The
rule matches what the review screen flags (``review-panel.tsx``).
"""

from __future__ import annotations

import re

from sqlalchemy.orm import sessionmaker

from backend.llm.extraction_schema import LLMExtractionData
from backend.pdf_ocr import layout_text
from backend.rag.chunking import TextChunk, chunk_page_text
from backend.rag.embeddings import embed_texts, embedding_model_name
from backend.rag.prompt import fold_disguises
from backend.rag.store import ReferencePassage, index_pdf_chunks
from backend.settings import settings


_VERIFIED = "Verified by a reviewer."

# Currencies the model may add to an amount the page prints bare.
_CURRENCY = re.compile(
    r"\b(?:euros?|eur|usd|cad|gbp|chf|sek|nok|dkk|pln|czk|huf|hrk|kuna|cny|rmb|jpy)\b",
    re.IGNORECASE,
)
_NUMERIC_DATE = re.compile(r"(?<!\d)(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?!\d)")
# A shorter value is too likely to be in an example by chance.
_COPY_MIN_LENGTH = 4
# The model repairs OCR misreadings, so a word this long may differ from the page
# by one letter in every eight. Numbers get no such allowance.
_NEAR_MIN_LENGTH = 4
# The extracted lists, and where each entry keeps the value read from the page.
_VALUE_FIELDS = (
    ("parties", "name"),
    ("dates", "value"),
    ("amounts", "value"),
    ("identifiers", "value"),
    ("key_values", "value"),
)


def _fold(value: str) -> str:
    """Letters and digits only, so spacing and punctuation do not matter."""
    return "".join(char for char in value.lower() if char.isalnum())


def _one_line(value: str) -> str:
    """Keep a value on its own line, so it cannot pose as another part of the
    record. Control characters, which PostgreSQL may reject, are dropped."""
    line = " ".join(re.sub(r"[\x00-\x1f\x7f]", " ", value).split())
    # Only render_record may say that a record was verified. The placeholder
    # stops the text around a removed phrase from joining into a new one.
    words = _VERIFIED.rstrip(".").split()
    marker = re.compile(r"\s*".join(map(re.escape, words)), re.IGNORECASE)
    # The prompt folds look-alike forms, so look for the phrase the same way.
    # Other values keep their own characters.
    # Dropping an invisible character can leave two spaces in a row.
    folded = " ".join(fold_disguises(line).split())
    return marker.sub("[removed]", folded) if marker.search(folded) else line


class _Evidence:
    """What the OCR read, and which parts of it it was unsure about."""

    def __init__(self, ocr_pages: list[dict]) -> None:
        self.text = _fold("\n".join(str(page.get("text") or "") for page in ocr_pages))
        self.uncertain: list[str] = []
        for page in ocr_pages:
            lines = page.get("low_confidence")
            if lines is None:  # results saved before pages listed them
                lines = layout_text(page.get("predictions") or [])[2]
            self.uncertain.extend(filter(None, map(_fold, lines)))

    def doubts(self, value: str) -> bool:
        wanted = _fold(value)
        # Nothing to check it by, such as punctuation only, is doubtful too.
        if not wanted or wanted not in self.text:
            return True
        return len(wanted) >= 2 and any(
            wanted in read or (len(read) >= 3 and read in wanted)
            for read in self.uncertain
        )


def _dates(text: str) -> set[tuple[int, int, int]]:
    """Every numeric date in ``text``, as (year, month, day) in each reading."""
    found = set()
    for first, second, third in _NUMERIC_DATE.findall(text):
        if len(first) == 4:
            readings = [(int(first), int(second), int(third))]
        else:
            year = int(third) % 100 + 2000
            # Day first or month first: both are printed.
            readings = [
                (year, int(second), int(first)),
                (year, int(first), int(second)),
            ]
        found.update((y, m, d) for y, m, d in readings if 1 <= m <= 12 and 1 <= d <= 31)
    return found


def restore_printed_amounts(
    analysis: LLMExtractionData, ocr_pages: list[dict]
) -> LLMExtractionData:
    """Move a currency code the page does not print next to an amount.

    Copying the form of the examples, the model writes ``5.50 USD`` where the
    page says ``5.50``. Such a value then looks absent from the page.
    """
    page = _fold("\n".join(str(item.get("text") or "") for item in ocr_pages))
    data = analysis.model_dump()
    for amount in data["amounts"]:
        value = amount["value"]
        code = _CURRENCY.search(value)
        if not code or _fold(value) in page:
            continue
        bare = " ".join(_CURRENCY.sub(" ", value).split())
        if _fold(bare) and _fold(bare) in page:
            amount["value"] = bare
            name = code.group().upper()
            amount["currency"] = amount["currency"] or (
                "EUR" if name.startswith("EURO") else name
            )
    return LLMExtractionData.model_validate(data)


def _nearly_in(wanted: str, text: str) -> bool:
    """Whether a stretch of ``text`` is ``wanted`` with a few letters changed."""
    if len(wanted) < _NEAR_MIN_LENGTH or any(char.isdigit() for char in wanted):
        return False
    # Edit distance to the closest substring: a match may start anywhere.
    previous = [0] * (len(text) + 1)
    for row, char in enumerate(wanted, start=1):
        current = [row]
        for column, other in enumerate(text, start=1):
            current.append(
                min(
                    previous[column] + 1,
                    current[column - 1] + 1,
                    previous[column - 1] + (char != other),
                )
            )
        previous = current
    return min(previous) <= max(1, len(wanted) // 8)


def drop_copied_values(
    analysis: LLMExtractionData,
    ocr_pages: list[dict],
    references: list[ReferencePassage],
) -> tuple[LLMExtractionData, list[tuple[str, str]]]:
    """Remove values the model took from a retrieved example, not from the page.

    A value goes only if the page does not hold it, even written differently,
    and an example does. Returns the analysis and the ``(field, value)`` removed.
    """
    raw = "\n".join(str(page.get("text") or "") for page in ocr_pages)
    page_text = _fold(raw)
    page_dates = _dates(raw)
    examples = _fold("\n".join(reference.content for reference in references))

    def copied(value: str) -> bool:
        wanted = _fold(value)
        if len(wanted) < _COPY_MIN_LENGTH or wanted not in examples:
            return False
        bare = _fold(_CURRENCY.sub(" ", value))
        on_page = wanted in page_text or (bool(bare) and bare in page_text)
        if on_page or _dates(value) & page_dates:
            return False
        return not _nearly_in(wanted, page_text)

    data = analysis.model_dump()
    removed: list[tuple[str, str]] = []
    for field, key in _VALUE_FIELDS:
        kept = []
        for item in data[field]:
            if copied(item[key]):
                removed.append((field, item[key]))
            else:
                kept.append(item)
        data[field] = kept
    return LLMExtractionData.model_validate(data), removed


def _flattened(analysis: LLMExtractionData) -> LLMExtractionData:
    def clean(value):
        if isinstance(value, str):
            return _one_line(value)
        if isinstance(value, list):
            return [clean(item) for item in value]
        if isinstance(value, dict):
            return {key: clean(item) for key, item in value.items()}
        return value

    return LLMExtractionData.model_validate(clean(analysis.model_dump()))


def render_record(
    analysis: LLMExtractionData,
    ocr_pages: list[dict],
    verified: bool,
) -> str | None:
    """One labelled line per fact, or ``None`` if nothing can be passed on."""
    analysis = _flattened(analysis)
    evidence = None if verified else _Evidence(ocr_pages)

    def trusted(value: str) -> bool:
        return evidence is None or not evidence.doubts(value)

    lines: list[str] = []
    if analysis.title and trusted(analysis.title):
        lines.append(f"Title: {analysis.title}")
    for party in analysis.parties:
        if trusted(party.name):
            role = f" ({party.role})" if party.role else ""
            lines.append(f"Party{role}: {party.name}")
    for date in analysis.dates:
        if trusted(date.value):
            lines.append(f"Date, {date.label}: {date.value}")
    for amount in analysis.amounts:
        if trusted(amount.value):
            currency = f" {amount.currency}" if amount.currency else ""
            lines.append(f"Amount, {amount.label}: {amount.value}{currency}")
    for identifier in analysis.identifiers:
        if trusted(identifier.value):
            lines.append(f"Identifier, {identifier.type}: {identifier.value}")
    for item in analysis.key_values:
        if trusted(item.value):
            lines.append(f"{item.label}: {item.value}")

    # The summary is the model's free text, which the OCR cannot vouch for.
    if analysis.summary and verified:
        lines.append(f"Summary: {analysis.summary}")
    if analysis.document_type:
        lines.insert(0, f"Document type: {analysis.document_type}")
    if not lines:
        return None
    # Again on whole lines: two fields side by side can spell the marker.
    lines = [_one_line(line) for line in lines]
    if verified:
        lines.insert(0, _VERIFIED)
    # Blank lines let a long record be split between facts, not inside one.
    return "\n\n".join(lines)


def index_record(
    session_factory: sessionmaker,
    *,
    pdf_id: str,
    user_id: str,
    analysis: LLMExtractionData,
    ocr_pages: list[dict],
    verified: bool,
    ocr_avg_confidence: float | None = None,
) -> int:
    """Replace what the corpus holds for ``pdf_id``; returns the chunk count."""
    record = render_record(analysis, ocr_pages, verified)
    contents = (
        chunk_page_text(
            record,
            chunk_size=settings.rag_chunk_size,
            overlap=settings.rag_chunk_overlap,
        )
        if record
        else []
    )[: settings.rag_index_max_chunks]
    return index_pdf_chunks(
        session_factory,
        pdf_id=pdf_id,
        user_id=user_id,
        # A record describes the whole document, not one of its pages.
        chunks=[
            TextChunk(page_number=1, chunk_index=index, content=content)
            for index, content in enumerate(contents)
        ],
        embeddings=embed_texts(contents) if contents else [],
        ocr_avg_confidence=ocr_avg_confidence,
        model_name=embedding_model_name(),
    )
