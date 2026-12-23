"""OCR fallback for PDF pages without embedded text."""

import json
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Any, Callable, TypedDict

from backend.logger import logger


# Suppress PaddlePaddle / oneDNN C++ library noise before PaddleOCR is imported.
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "1")
os.environ.setdefault("GLOG_v", "0")
os.environ.setdefault("KMP_WARNINGS", "0")

_ocr_pipeline: Any = None
_ocr_language: str | None = None
_ocr_init_lock = Lock()
_pipeline_lock = Lock()


class OcrPageResult(TypedDict):
    text: str
    predictions: list[dict[str, Any]]


def _clear_pdx_initialization_state() -> None:
    """Remove stale PDX initialization state left by a previous (possibly failed) import.

    PaddleX's ``repo_manager.initialize()`` persists an "initialized" marker in
    ``PADDLEX_HOME`` (default ``/root/.paddlex``). If an earlier paddleocr import
    partially ran and then failed (for example because ``libGL.so.1`` was missing),
    that marker is left on disk in the shared ``paddleocr_cache`` volume. A
    subsequent import sees the marker and refuses to reinitialize with:

        RuntimeError: PDX has already been initialized. Reinitialization is not supported.

    Clearing the marker lets the import proceed normally. Model weights stored in
    the same directory are left untouched.
    """
    import glob
    import shutil

    pdx_home = os.environ.get("PADDLEX_HOME", "/root/.paddlex")
    if not os.path.isdir(pdx_home):
        return

    marker_names = (
        ".pdx_initialized",
        "pdx_initialized",
        ".initialized",
        "initialized",
        "paddlex.lock",
        "repo_manager.lock",
    )
    for name in marker_names:
        path = os.path.join(pdx_home, name)
        if os.path.exists(path):
            logger.warning("Removing stale PDX initialization marker: %s", path)
            try:
                if os.path.isdir(path):
                    shutil.rmtree(path, ignore_errors=True)
                else:
                    os.remove(path)
            except OSError:
                logger.debug("Failed to remove PDX marker: %s", path)

    for path in glob.glob(os.path.join(pdx_home, "**", "*.lock"), recursive=True):
        logger.warning("Removing stale PDX lock file: %s", path)
        try:
            os.remove(path)
        except OSError:
            pass


def _get_ocr_pipeline(language: str) -> Any:
    global _ocr_pipeline, _ocr_language

    with _ocr_init_lock:
        if _ocr_pipeline is None or _ocr_language != language:
            try:
                from paddleocr import PaddleOCR
            except ImportError as exc:
                logger.error("PaddleOCR initialization failed: dependency unavailable language=%s", language)
                raise RuntimeError(
                    "PaddleOCR is unavailable; install the OCR dependencies"
                ) from exc
            except RuntimeError as exc:
                if "already been initialized" not in str(exc):
                    raise
                # PDX was already initialized, typically because a previous import
                # partially ran and left state in the shared cache volume. Clear it
                # and retry the import.
                logger.warning(
                    "PaddleOCR import failed: PDX already initialized. Clearing "
                    "stale state and retrying language=%s: %s",
                    language,
                    exc,
                )
                _clear_pdx_initialization_state()
                from paddleocr import PaddleOCR

            logger.info("PaddleOCR initialization started: language=%s", language)
            initialized = time.perf_counter()
            try:
                _ocr_pipeline = PaddleOCR(
                    lang=language,
                    device="cpu",
                    engine="paddle",
                    use_doc_orientation_classify=False,
                    use_doc_unwarping=False,
                    use_textline_orientation=False,
                )
            except Exception:
                logger.exception("PaddleOCR initialization failed: language=%s", language)
                raise
            _ocr_language = language
            logger.info(
                "PaddleOCR initialization completed: language=%s elapsed=%.2fs",
                language,
                time.perf_counter() - initialized,
            )

        return _ocr_pipeline


def _recognized_ocr_data(
    predictions: Any,
) -> tuple[str, list[dict[str, Any]]]:
    lines: list[str] = []
    raw_predictions: list[dict[str, Any]] = []
    for prediction in predictions:
        payload = getattr(prediction, "json", prediction)
        if callable(payload):
            payload = payload()
        if isinstance(payload, str):
            payload = json.loads(payload)
        if not isinstance(payload, dict):
            continue

        stored_payload = {
            key: value for key, value in payload.items() if key != "input_path"
        }
        raw_predictions.append(
            json.loads(json.dumps(stored_payload, ensure_ascii=False))
        )

        result = payload.get("res", payload)
        if not isinstance(result, dict):
            continue
        lines.extend(
            text.strip()
            for text in result.get("rec_texts", [])
            if isinstance(text, str) and text.strip()
        )

    return "\n".join(lines), raw_predictions


def recognize_pdf_pages(
    pdf_path: Path,
    page_numbers: list[int],
    *,
    language: str = "en",
    progress_callback: Callable[[int, int], None] | None = None,
) -> dict[int, OcrPageResult]:
    if not page_numbers:
        logger.debug("OCR called with no page numbers: pdf=%s", pdf_path.name)
        return {}

    logger.debug("OCR starting: pdf=%s pages=%d language=%s", pdf_path.name, len(page_numbers), language)
    try:
        import pypdfium2 as pdfium
    except ImportError as exc:
        raise RuntimeError("pypdfium2 is unavailable; install the OCR dependencies") from exc

    logger.info("PDF page OCR started: pdf=%s pages=%d language=%s", pdf_path.name, len(page_numbers), language)
    pipeline = _get_ocr_pipeline(language)
    recognized: dict[int, OcrPageResult] = {}
    with TemporaryDirectory(prefix="pdf-ocr-") as temp_dir:
        with _pipeline_lock:
            with pdfium.PdfDocument(str(pdf_path)) as document:
                for page_number in page_numbers:
                    page_started = time.perf_counter()
                    logger.info("PDF OCR page started: pdf=%s page=%d", pdf_path.name, page_number + 1)
                    image_path = Path(temp_dir) / f"page-{page_number + 1}.png"
                    document[page_number].render(scale=200 / 72).to_pil().save(
                        str(image_path)
                    )
                    predictions = pipeline.predict(str(image_path))
                    logger.debug("OCR page prediction received: pdf=%s page=%d predictions_type=%s", pdf_path.name, page_number + 1, type(predictions).__name__)
                    text, raw_predictions = _recognized_ocr_data(predictions)
                    recognized[page_number] = {
                        "text": text,
                        "predictions": raw_predictions,
                    }
                    if progress_callback:
                        progress_callback(page_number + 1, len(page_numbers))
                    logger.info(
                        "PDF OCR page completed: pdf=%s page=%d chars=%d elapsed=%.2fs",
                        pdf_path.name,
                        page_number + 1,
                        len(text),
                        time.perf_counter() - page_started,
                    )

    logger.info("PDF page OCR completed: pdf=%s pages=%d", pdf_path.name, len(page_numbers))
    logger.debug("OCR result summary: pdf=%s pages=%d total_chars=%d", pdf_path.name, len(recognized), sum(len(page["text"]) for page in recognized.values()))
    return recognized