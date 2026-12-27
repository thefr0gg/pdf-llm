"""Turning one uploaded PDF into a saved extraction.

``run_extraction`` reads as the list of steps; each step is one function. A step
that cannot continue raises ``ExtractionError``, which the route turns into the
progress event and the HTTP response.
"""

import time
from collections import Counter
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Literal

import httpx
from pydantic import ValidationError
from pypdf import PdfReader
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import State

from backend.database.tables import PdfExtraction, UploadedPdf
from backend.extraction import (
    MAX_OUTPUT_TOKENS,
    TEMPERATURES,
    build_messages,
    chat_template_kwargs_for_model,
    merge_extractions,
    split_document,
)
from backend.extraction_progress import extraction_progress_broker
from backend.llm import chat_completion
from backend.llm.config import get_llm_config
from backend.llm.extraction_schema import (
    LLM_EXTRACTION_RESPONSE_FORMAT,
    LLMExtractionData,
)
from backend.logger import logger
from backend.pdf.queries import average_ocr_confidence
from backend.pdf.uploads import storage_manager
from backend.pdf_ocr import PageTooLargeError, recognize_pdf_pages
from backend.rag import (
    ReferencePassage,
    drop_copied_values,
    index_record,
    prepare_rag_context,
    restore_printed_amounts,
)
from backend.resource_monitor import ProcessResourceMonitor
from backend.route_models.pdf import PdfExtractionProgressEvent, PdfExtractionStage
from backend.settings import settings


class ExtractionError(Exception):
    """A step that cannot continue: where it stopped and what to answer."""

    def __init__(self, stage: PdfExtractionStage, status_code: int, detail: str):
        super().__init__(detail)
        self.stage = stage
        self.status_code = status_code
        self.detail = detail


def set_progress(
    pdf_id: str,
    status: Literal["running", "completed", "failed"],
    stage: PdfExtractionStage | None = None,
    current_page: int | None = None,
    total_pages: int | None = None,
) -> PdfExtractionProgressEvent:
    """Publish an extraction progress update to WebSocket subscribers."""
    return extraction_progress_broker.set_progress(
        pdf_id=pdf_id,
        status=status,
        stage=stage,
        current_page=current_page,
        total_pages=total_pages,
    )


@contextmanager
def _step(pdf_id: str, name: str):
    """Log how long a step took. Failures are logged where they are raised."""
    started = time.perf_counter()
    yield
    logger.info(
        "PDF step completed: pdf_id=%s step=%s elapsed=%.2fs",
        pdf_id,
        name,
        time.perf_counter() - started,
    )


def _locate_file(record: UploadedPdf) -> Path:
    try:
        return storage_manager().get_path(record.stored_name)
    except FileNotFoundError as exc:
        logger.warning(
            "Stored PDF is missing: pdf_id=%s stored_name=%s",
            record.id,
            record.stored_name,
        )
        raise ExtractionError("reading_pdf", 404, "PDF file not found") from exc


def _count_pages(pdf_id: str, path: Path) -> int:
    try:
        page_count = len(PdfReader(str(path)).pages)
    except Exception as exc:
        logger.error(
            "Could not read PDF: pdf_id=%s error=%s", pdf_id, exc, exc_info=True
        )
        raise ExtractionError("reading_pdf", 422, f"Could not read PDF: {exc}") from exc
    if page_count > settings.pdf_max_pages:
        raise ExtractionError(
            "reading_pdf",
            422,
            f"This PDF has {page_count} pages; the limit is {settings.pdf_max_pages}.",
        )
    return page_count


async def _read_pages(
    pdf_id: str, path: Path, page_count: int, language: str
) -> list[dict[str, Any]]:
    """OCR every page, reporting progress page by page."""

    def report(current_page: int, total_pages: int) -> None:
        set_progress(pdf_id, "running", "ocr", current_page, total_pages)

    try:
        results = await run_in_threadpool(
            recognize_pdf_pages,
            path,
            list(range(page_count)),
            language=language,
            progress_callback=report,
        )
    except PageTooLargeError as exc:
        raise ExtractionError("ocr", 422, str(exc)) from exc
    except Exception as exc:
        logger.error("PDF OCR failed: pdf_id=%s error=%s", pdf_id, exc, exc_info=True)
        raise ExtractionError(
            "initializing_ocr", 502, f"PDF OCR failed: {exc}"
        ) from exc
    return [
        {"page": number + 1, **results.get(number, {"text": "", "predictions": []})}
        for number in range(page_count)
    ]


def _split_text(ocr_data: list[dict[str, Any]]) -> tuple[str, list[str]]:
    """The document's whole text, and the parts the model will be given."""
    text = "\n\n".join(page["text"] for page in ocr_data).strip()
    if not text:
        raise ExtractionError(
            "preparing_text", 422, "OCR did not detect any text in this PDF."
        )
    # The whole document reaches the model; long ones are split into parts.
    parts = split_document(
        [page.get("marked_text") or page["text"] for page in ocr_data],
        settings.rag_document_char_budget,
    )
    if len(parts) > settings.llm_max_document_parts:
        raise ExtractionError(
            "preparing_text", 422, "This PDF has too much text to process."
        )
    return text, parts


async def _find_references(app_state: State, pdf_id: str, ocr_data: list):
    """Similar records from the corpus, or None when retrieval is unavailable."""
    try:
        return await run_in_threadpool(
            prepare_rag_context,
            app_state.db_sessionmaker,
            pages=ocr_data,
            exclude_pdf_id=pdf_id,
        )
    except Exception as exc:
        # Extraction must not fail because retrieval is unavailable.
        logger.exception(
            "PDF RAG retrieval failed; continuing without it: pdf_id=%s error=%s",
            pdf_id,
            exc,
        )
        return None


async def _ask_model(
    document_part: str,
    *,
    config: dict[str, Any],
    custom_prompt: str,
    references: list[ReferencePassage],
    part_number: int,
    part_count: int,
):
    """The model's answer for one part of a document.

    A cut-off answer is retried at the next temperature, then once without the
    reference examples: they can draw out a far longer answer, and retrieval
    must never be what fails an extraction.
    """
    for examples in [references, []] if references else [[]]:
        for temperature in TEMPERATURES:
            completion = await chat_completion(
                base_url=settings.llm_base_url,
                model=config["model_name"],
                messages=build_messages(
                    document_part,
                    extraction_prompt=config["extraction_prompt"],
                    custom_prompt=custom_prompt,
                    references=examples,
                    part_number=part_number,
                    part_count=part_count,
                ),
                temperature=temperature,
                max_tokens=MAX_OUTPUT_TOKENS,
                timeout_seconds=settings.llm_timeout_seconds,
                # A continuation would restart the constrained JSON grammar,
                # so a cut-off answer cannot be stitched back together.
                max_continuations=0,
                response_format=LLM_EXTRACTION_RESPONSE_FORMAT,
                chat_template_kwargs=chat_template_kwargs_for_model(
                    config["model_name"]
                ),
            )
            if completion.finish_reason != "length":
                return completion
        if examples:
            logger.warning(
                "LLM answer cut off; retrying without references: part=%d", part_number
            )
    return completion


def _parse_answer(pdf_id: str, completion) -> LLMExtractionData:
    """The model's answer as data, rejecting empty, cut-off, or invalid ones."""
    if not completion.content.strip():
        logger.error(
            "PDF LLM returned no visible answer: pdf_id=%s finish_reason=%s completion_tokens=%s",
            pdf_id,
            completion.finish_reason,
            completion.completion_tokens,
        )
        raise ExtractionError(
            "llm",
            502,
            "The LLM returned an empty answer. Check its output limit and reasoning settings.",
        )
    if completion.finish_reason == "length":
        raise ExtractionError(
            "llm",
            502,
            "The LLM answer was cut off. Lower RAG_DOCUMENT_CHAR_BUDGET or raise LLAMA_CTX_SIZE.",
        )
    try:
        return LLMExtractionData.model_validate_json(completion.content)
    except ValidationError as exc:
        # Only the count: the error text quotes the document.
        logger.error(
            "PDF LLM response did not match the required schema: pdf_id=%s finish_reason=%s validation_errors=%d",
            pdf_id,
            completion.finish_reason,
            exc.error_count(),
        )
        raise ExtractionError(
            "llm",
            502,
            "The LLM response did not match the required extraction JSON format.",
        ) from exc


def _add(total: int | None, more: int | None) -> int | None:
    return total if more is None else (total or 0) + more


async def _analyse(
    pdf_id: str,
    parts: list[str],
    *,
    config: dict[str, Any],
    custom_prompt: str,
    references: list[ReferencePassage],
) -> tuple[list[LLMExtractionData], int | None, int | None]:
    """Each part's data, with the prompt and completion tokens used."""
    results: list[LLMExtractionData] = []
    prompt_tokens = completion_tokens = None
    for number, part in enumerate(parts, start=1):
        try:
            completion = await _ask_model(
                part,
                config=config,
                custom_prompt=custom_prompt,
                references=references,
                part_number=number,
                part_count=len(parts),
            )
        except httpx.TimeoutException as exc:
            logger.error(
                "PDF LLM extraction timed out: pdf_id=%s model=%s timeout_seconds=%d error=%s",
                pdf_id,
                config["model_name"],
                settings.llm_timeout_seconds,
                exc,
                exc_info=True,
            )
            raise ExtractionError(
                "llm",
                504,
                "The local LLM did not respond within the configured timeout. "
                "Increase LLM_TIMEOUT_SECONDS if prompt processing is slow.",
            ) from exc
        except Exception as exc:
            logger.error(
                "PDF LLM extraction failed: pdf_id=%s model=%s error=%s",
                pdf_id,
                config["model_name"],
                exc,
                exc_info=True,
            )
            raise ExtractionError("llm", 502, f"LLM inference failed: {exc}") from exc
        logger.debug(
            "PDF LLM part completed: pdf_id=%s part=%d/%d finish_reason=%s",
            pdf_id,
            number,
            len(parts),
            completion.finish_reason,
        )
        results.append(_parse_answer(pdf_id, completion))
        prompt_tokens = _add(prompt_tokens, completion.prompt_tokens)
        completion_tokens = _add(completion_tokens, completion.completion_tokens)
    return results, prompt_tokens, completion_tokens


def _clean_result(
    pdf_id: str,
    results: list[LLMExtractionData],
    ocr_data: list,
    references: list[ReferencePassage],
) -> LLMExtractionData:
    """Merge the parts and undo what the model added to the page's values."""
    merged = restore_printed_amounts(merge_extractions(results), ocr_data)
    if not references:
        return merged
    merged, copied = drop_copied_values(merged, ocr_data, references)
    if copied:
        logger.info(
            "PDF values copied from references removed: pdf_id=%s count=%d fields=%s",
            pdf_id,
            len(copied),
            dict(Counter(field for field, _ in copied)),
        )
    return merged


async def _index_result(
    app_state: State,
    pdf_id: str,
    user_id: str,
    analysis: LLMExtractionData,
    ocr_data: list,
) -> int | None:
    """Add the result to the corpus; return the number of chunks stored."""
    try:
        return await run_in_threadpool(
            index_record,
            app_state.db_sessionmaker,
            pdf_id=pdf_id,
            user_id=user_id,
            analysis=analysis,
            ocr_pages=ocr_data,
            verified=False,
            ocr_avg_confidence=average_ocr_confidence(ocr_data),
        )
    except Exception as exc:
        # The extraction is complete and valid; a vector-store hiccup must not
        # lose it.
        logger.exception("PDF RAG indexing failed: pdf_id=%s error=%s", pdf_id, exc)
        return None


def _save(db: Session, extraction: PdfExtraction) -> PdfExtraction:
    db.add(extraction)
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception(
            "Could not save PDF extraction history: pdf_id=%s", extraction.pdf_id
        )
        raise ExtractionError(
            "saving", 500, "Could not save PDF extraction history."
        ) from exc
    db.refresh(extraction)
    return extraction


def _elapsed_ms(started: float) -> int:
    return round((time.perf_counter() - started) * 1000)


async def run_extraction(
    db: Session,
    app_state: State,
    record: UploadedPdf,
    user_id: str,
    custom_prompt: str,
) -> PdfExtraction:
    """OCR the PDF, ask the model about it, and save what it found."""
    pdf_id = record.id

    def report(stage: PdfExtractionStage) -> None:
        set_progress(pdf_id, "running", stage, page_count, page_count)

    set_progress(pdf_id, "running", "reading_pdf")
    path = _locate_file(record)
    started = time.perf_counter()
    with _step(pdf_id, "reading_pdf"):
        page_count = _count_pages(pdf_id, path)

    config = get_llm_config()
    ocr_started = time.perf_counter()
    set_progress(pdf_id, "running", "initializing_ocr", 0, page_count)
    with _step(pdf_id, "ocr"), ProcessResourceMonitor() as monitor:
        ocr_data = await _read_pages(pdf_id, path, page_count, config["ocr_language"])
    ocr_duration_ms = _elapsed_ms(ocr_started)
    usage = monitor.usage

    report("preparing_text")
    with _step(pdf_id, "preparing_text"):
        text, parts = _split_text(ocr_data)

    rag_started = time.perf_counter()
    context = None
    if settings.rag_enabled:
        report("retrieval")
        with _step(pdf_id, "retrieval"):
            context = await _find_references(app_state, pdf_id, ocr_data)
    references = context.references if context is not None else []

    llm_started = time.perf_counter()
    report("llm")
    with _step(pdf_id, "llm"):
        results, prompt_tokens, completion_tokens = await _analyse(
            pdf_id,
            parts,
            config=config,
            custom_prompt=custom_prompt,
            references=references,
        )
    llm_duration_ms = _elapsed_ms(llm_started)
    total_duration_ms = _elapsed_ms(started)
    merged = _clean_result(pdf_id, results, ocr_data, references)
    analysis = merged.model_dump_json(indent=2)

    indexed_chunks = rag_duration_ms = None
    if settings.rag_enabled:
        report("indexing")
        with _step(pdf_id, "indexing"):
            indexed_chunks = await _index_result(
                app_state, pdf_id, user_id, merged, ocr_data
            )
        rag_duration_ms = _elapsed_ms(rag_started)

    report("saving")
    with _step(pdf_id, "saving"):
        extraction = _save(
            db,
            PdfExtraction(
                pdf_id=pdf_id,
                page_count=page_count,
                extracted_text=text[:16000],
                analysis=analysis,
                ocr_data=ocr_data,
                pdf_size_bytes=record.size_bytes,
                total_duration_ms=total_duration_ms,
                ocr_duration_ms=ocr_duration_ms,
                ocr_process_cpu_time_ms=usage.cpu_time_ms,
                ocr_process_peak_rss_bytes=usage.peak_rss_bytes,
                ocr_process_peak_rss_delta_bytes=usage.peak_rss_delta_bytes,
                llm_duration_ms=llm_duration_ms,
                extracted_text_chars=len(text),
                analysis_chars=len(analysis),
                llm_prompt_tokens=prompt_tokens,
                llm_completion_tokens=completion_tokens,
                llm_model=config["model_name"],
                ocr_language=config["ocr_language"],
                rag_reference_count=(len(references) if context is not None else None),
                rag_reference_docs=(
                    len({passage.pdf_id for passage in references})
                    if context is not None
                    else None
                ),
                rag_indexed_chunks=indexed_chunks,
                rag_duration_ms=rag_duration_ms,
            ),
        )
    set_progress(pdf_id, "completed", "saving", page_count, page_count)
    return extraction
