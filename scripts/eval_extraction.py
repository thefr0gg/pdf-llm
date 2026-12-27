#!/usr/bin/env python3
"""Measure extraction accuracy against hand-checked JSON.

Gold files live in ``data/eval/gold/*.json``::

    {"file": "archive/2024/de/x.pdf", "checked": false,
     "amounts": ["12.50"], "dates": ["2024-07-15"],
     "identifiers": ["DE123456789"], "parties": ["Rewe"]}

List only values printed on the document that must be extracted. Each category
is scored by recall: was the expected value present in the model's answer?

    poetry run python scripts/eval_extraction.py --variant plain
    poetry run python scripts/eval_extraction.py --variant layout

``plain`` sends bare OCR lines (the old input); ``layout`` sends rebuilt rows
with low-confidence markers. RAG references are not included (no database).
OCR results are cached under ``data/eval/ocr``.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from backend.extraction import (  # noqa: E402
    MAX_OUTPUT_TOKENS,
    TEMPERATURES,
    build_messages,
    chat_template_kwargs_for_model,
    merge_extractions,
    split_document,
)
from backend.llm.client import chat_completion  # noqa: E402
from backend.llm.config import DEFAULT_EXTRACTION_PROMPT  # noqa: E402
from backend.llm.extraction_schema import (  # noqa: E402
    LLM_EXTRACTION_RESPONSE_FORMAT,
    LLMExtractionData,
)
from backend.pdf_ocr import layout_text, recognize_pdf_pages  # noqa: E402
from backend.settings import settings  # noqa: E402

CATEGORIES = ("amounts", "dates", "identifiers", "parties")


def _fold(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    return "".join(char for char in decomposed if char.isalnum())


def _amount(value: str) -> str | None:
    """Normalize "1.234,50 EUR" and "$1,234.50" to "1234.50"."""
    match = re.search(r"-?\d[\d.,' ]*", value)
    if not match:
        return None
    number = re.sub(r"[' ]", "", match.group()).rstrip(".,")
    decimals = re.search(r"[.,](\d{1,2})$", number)
    whole = number[: decimals.start()] if decimals else number
    fraction = decimals.group(1) if decimals else ""
    return f"{int(re.sub(r'[.,]', '', whole) or 0)}.{fraction:0<2}"


def _date_matches(expected: str, actual: str) -> bool:
    """Compare an ISO date with the document's own day/month/year wording."""
    year, month, day = (int(part) for part in expected.split("-"))
    numbers = [int(part) for part in re.findall(r"\d+", actual)]
    if len(numbers) < 2:
        return False
    has_year = year in numbers or year % 100 in numbers
    if len(numbers) >= 3:
        head = numbers[:3]
        return has_year and month in head and day in head
    return has_year and day in numbers  # month written as a word


def _found(category: str, expected: str, actual: list[str]) -> bool:
    if category == "amounts":
        return _amount(expected) in {_amount(value) for value in actual}
    if category == "dates":
        return any(_date_matches(expected, value) for value in actual)
    wanted = _fold(expected)
    return any(wanted in _fold(value) for value in actual)


def _values(category: str, result: LLMExtractionData) -> list[str]:
    values = [
        getattr(item, "name" if category == "parties" else "value")
        for item in getattr(result, category)
    ]
    # Accept a right value filed under key_values or the title.
    values += [item.value for item in result.key_values]
    if category == "parties" and result.title:
        values.append(result.title)
    return values


def _ocr(pdf: Path, language: str) -> list[dict]:
    cache = ROOT / "data" / "eval" / "ocr" / f"{language}-{pdf.stem}.json"
    if cache.is_file():
        return json.loads(cache.read_text(encoding="utf-8"))
    from pypdf import PdfReader

    numbers = list(range(len(PdfReader(str(pdf)).pages)))
    results = recognize_pdf_pages(pdf, numbers, language=language)
    pages = [results[number]["predictions"] for number in numbers]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(pages, ensure_ascii=False), encoding="utf-8")
    return pages


def _page_text(predictions: list[dict], variant: str) -> str:
    if variant == "layout":
        return layout_text(predictions)[1]
    return "\n".join(
        text.strip()
        for prediction in predictions
        for text in prediction.get("res", prediction).get("rec_texts", [])
        if text.strip()
    )


async def _extract(pages: list[str], args: argparse.Namespace) -> LLMExtractionData:
    parts = split_document(pages, settings.rag_document_char_budget)
    results = []
    for number, part in enumerate(parts, start=1):
        for temperature in TEMPERATURES:
            completion = await chat_completion(
                base_url=args.base_url,
                model=args.model,
                messages=build_messages(
                    part,
                    extraction_prompt=DEFAULT_EXTRACTION_PROMPT,
                    part_number=number,
                    part_count=len(parts),
                ),
                temperature=temperature,
                max_tokens=MAX_OUTPUT_TOKENS,
                max_continuations=0,
                response_format=LLM_EXTRACTION_RESPONSE_FORMAT,
                chat_template_kwargs=chat_template_kwargs_for_model(args.model),
            )
            if completion.finish_reason != "length":
                break
        results.append(LLMExtractionData.model_validate_json(completion.content))
    return merge_extractions(results)


async def run(args: argparse.Namespace) -> None:
    gold_files = sorted((ROOT / "data" / "eval" / "gold").glob("*.json"))
    if not gold_files:
        raise SystemExit("No gold files in data/eval/gold")

    totals = {category: [0, 0] for category in CATEGORIES}
    report = []
    unchecked = 0
    for gold_file in gold_files:
        gold = json.loads(gold_file.read_text(encoding="utf-8"))
        unchecked += not gold.get("checked", False)
        entry: dict[str, object] = {"file": gold["file"], "missed": {}}
        try:
            predictions = _ocr(ROOT / gold["file"], args.language)
            result = await _extract(
                [_page_text(page, args.variant) for page in predictions], args
            )
        except Exception as exc:  # a failed document counts as all missed
            entry["error"] = f"{type(exc).__name__}: {exc}"
            result = None
        else:
            entry["result"] = result.model_dump()
        for category in CATEGORIES:
            for expected in gold.get(category, []):
                hit = result is not None and _found(
                    category, expected, _values(category, result)
                )
                totals[category][0] += hit
                totals[category][1] += 1
                if not hit:
                    entry["missed"].setdefault(category, []).append(expected)
        report.append(entry)
        print(f"{gold_file.stem}: missed {entry['missed'] or 'nothing'}")

    print(f"\nVariant: {args.variant}  documents: {len(gold_files)}")
    for category, (hits, count) in totals.items():
        if count:
            print(f"  {category:12} {hits}/{count}  {hits / count:.1%}")
    hits = sum(value[0] for value in totals.values())
    count = sum(value[1] for value in totals.values())
    print(f"  {'all':12} {hits}/{count}  {hits / count:.1%}")
    if unchecked:
        print(f"Warning: {unchecked} gold files are not marked as hand-checked.")

    output = ROOT / "data" / "eval" / f"report-{args.variant}.json"
    output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--variant", choices=("plain", "layout"), default="layout")
    parser.add_argument(
        "--base-url",
        default=os.environ.get("LLM_BASE_URL", "http://127.0.0.1:8080/v1"),
    )
    parser.add_argument("--model", default="qwen3.5-4b-q4_k_m.gguf")
    parser.add_argument("--language", default="fr", help="PaddleOCR language")
    asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    main()
