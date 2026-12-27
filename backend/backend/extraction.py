"""Prompt assembly and result merging for PDF extraction.

Shared by the extraction route and ``scripts/eval_extraction.py`` so that the
evaluation measures exactly what production sends to the model.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from backend.llm.extraction_schema import (
    LLM_EXTRACTION_SYSTEM_PROMPT,
    LLMExtractionData,
)
from backend.rag.prompt import RAG_SYSTEM_PROMPT_ADDENDUM, build_extraction_context
from backend.rag.store import ReferencePassage

MAX_OUTPUT_TOKENS = 4096
# A cut-off answer is usually a repetition loop, which a second attempt at a
# higher temperature escapes.
TEMPERATURES = (0.1, 0.5)

LOW_CONFIDENCE_PROMPT = (
    "A marker such as \u27e8?0.62\u27e9 follows text that OCR read with low "
    "confidence (the number is the confidence). Characters there may be wrong "
    "or missing. Never copy the marker into your answer."
)

_MARKER_PATTERN = re.compile(r"\s*\u27e8\?[0-9.]+\u27e9")


def chat_template_kwargs_for_model(model_name: str) -> dict[str, object] | None:
    # The configured model name may be a llama.cpp model ID or a full path
    # (for example "/models/qwen3.5-4b-q4_k_m.gguf").
    basename = Path(model_name.replace("\\", "/")).name.lower()
    if basename.startswith("qwen3"):
        return {"enable_thinking": False}
    return None


def split_document(pages: list[str], char_budget: int) -> list[str]:
    """Split page texts into parts of at most ``char_budget``, losing nothing.

    Breaks fall between lines, so a printed row is never cut in two unless a
    single row is longer than the whole budget.
    """
    parts: list[str] = []
    current = ""
    for page in pages:
        separator = "\n\n"
        for line in page.strip().split("\n"):
            while len(line) > char_budget:
                if current:
                    parts.append(current)
                    current = ""
                parts.append(line[:char_budget])
                line = line[char_budget:]
            if current and len(current) + len(separator) + len(line) > char_budget:
                parts.append(current)
                current = ""
            current = f"{current}{separator}{line}" if current else line
            separator = "\n"
    if current.strip():
        parts.append(current)
    return parts


def build_messages(
    document_part: str,
    *,
    extraction_prompt: str,
    custom_prompt: str = "",
    references: list[ReferencePassage] | None = None,
    part_number: int = 1,
    part_count: int = 1,
) -> list[dict[str, str]]:
    text = build_extraction_context(
        selected_text=document_part,
        references=references or [],
    )
    if part_count > 1:
        text = (
            f"(Part {part_number} of {part_count} of one document. Extract only "
            f"what appears in this part.)\n{text}"
        )
    # A prompt saved without the placeholder must still carry the document.
    if "{text}" not in extraction_prompt:
        extraction_prompt = f"{extraction_prompt}\n\nPDF TEXT:\n{{text}}"
    user_prompt = extraction_prompt.replace("{text}", text)
    if custom_prompt:
        user_prompt = (
            f"Additional extraction instructions for this PDF:\n{custom_prompt}\n\n"
            f"{user_prompt}"
        )

    system_prompt = LLM_EXTRACTION_SYSTEM_PROMPT
    if _MARKER_PATTERN.search(text):
        system_prompt = f"{system_prompt}\n\n{LOW_CONFIDENCE_PROMPT}"
    if references:
        system_prompt = f"{system_prompt}\n\n{RAG_SYSTEM_PROMPT_ADDENDUM}"

    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]


def _without_markers(value: object) -> object:
    if isinstance(value, str):
        return _MARKER_PATTERN.sub("", value)
    if isinstance(value, list):
        return [_without_markers(item) for item in value]
    if isinstance(value, dict):
        return {key: _without_markers(item) for key, item in value.items()}
    return value


def merge_extractions(results: list[LLMExtractionData]) -> LLMExtractionData:
    """Combine per-part results: first non-null scalar, de-duplicated lists."""
    merged: dict[str, object] = {}
    for result in results:
        for key, value in _without_markers(result.model_dump()).items():
            if isinstance(value, list):
                items = merged.setdefault(key, [])
                seen = {json.dumps(item, sort_keys=True) for item in items}
                for item in value:
                    fingerprint = json.dumps(item, sort_keys=True)
                    if fingerprint not in seen:
                        seen.add(fingerprint)
                        items.append(item)
            elif merged.get(key) is None:
                merged[key] = value
    return LLMExtractionData.model_validate(merged)
