"""Page OCR with PaddleOCR, including layout-aware text reconstruction."""

import json
import math
import os
import time
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Any, TypedDict

from backend.logger import logger
from backend.ocr_noise import clean_line, is_cjk_page
from backend.settings import settings

# Suppress PaddlePaddle / oneDNN C++ library noise before PaddleOCR is imported.
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "1")
os.environ.setdefault("GLOG_v", "0")
os.environ.setdefault("KMP_WARNINGS", "0")

_ocr_pipeline: Any = None
_ocr_language: str | None = None
_ocr_init_lock = Lock()
_pipeline_lock = Lock()
# PDFium is not thread-safe. Held only while rendering, so page previews are not
# blocked for the duration of an OCR run.
_pdfium_lock = Lock()
# Recognized boxes are in pixels of a page rendered at this scale.
RENDER_SCALE = 200 / 72
# A side this long is unusable for OCR however small the page area is.
MAX_PAGE_SIDE_PIXELS = 20_000


class OcrPageResult(TypedDict):
    # Rows in reading order, without annotations (embeddings and history).
    text: str
    # The same rows with low-confidence markers, for the LLM.
    marked_text: str
    low_confidence: list[str]
    predictions: list[dict[str, Any]]


class _Line(TypedDict):
    text: str
    score: float | None
    box: tuple[float, float, float, float] | None


def _box(value: Any) -> tuple[float, float, float, float] | None:
    if (
        isinstance(value, (list, tuple))
        and len(value) == 4
        and all(isinstance(number, (int, float)) for number in value)
    ):
        return tuple(float(number) for number in value)  # type: ignore[return-value]
    return None


def _same_row(box: tuple, other: tuple) -> bool:
    """Whether two boxes sit side by side on one printed line."""
    height = min(box[3] - box[1], other[3] - other[1])
    width = min(box[2] - box[0], other[2] - other[0])
    vertical = min(box[3], other[3]) - max(box[1], other[1])
    horizontal = min(box[2], other[2]) - max(box[0], other[0])
    return height > 0 and vertical >= height * 0.5 and horizontal <= width * 0.3


def _group_rows(lines: list[_Line]) -> list[list[_Line]]:
    """Group boxes into printed rows, top to bottom and left to right.

    Each box is compared with its horizontally nearest neighbour in a row, not
    with the row as a whole, so slightly tilted photos still group correctly.
    Without boxes, the recognition order is kept.
    """
    if any(line["box"] is None for line in lines):
        return [[line] for line in lines]

    def centre_y(line: _Line) -> float:
        return (line["box"][1] + line["box"][3]) / 2

    rows: list[list[_Line]] = []
    for line in sorted(lines, key=centre_y):
        box = line["box"]
        for row in reversed(rows):
            nearest = min(row, key=lambda item: abs(item["box"][0] - box[0]))
            if _same_row(box, nearest["box"]) and not any(
                min(box[2], item["box"][2]) - max(box[0], item["box"][0])
                > min(box[2] - box[0], item["box"][2] - item["box"][0]) * 0.3
                for item in row
            ):
                row.append(line)
                break
        else:
            rows.append([line])
    for row in rows:
        row.sort(key=lambda item: item["box"][0])
    return rows


def _uncertain(line: _Line, threshold: float) -> bool:
    score = line["score"]
    # Low-scored punctuation (rules, asterisks) is noise, not missing text.
    return (
        score is not None
        and score < threshold
        and any(char.isalnum() for char in line["text"])
    )


def _marked(line: _Line, threshold: float) -> str:
    if not _uncertain(line, threshold):
        return line["text"]
    return f"{line['text']} \u27e8?{line['score']:.2f}\u27e9"


def layout_text(
    predictions: list[dict[str, Any]],
    *,
    low_confidence: float | None = None,
) -> tuple[str, str, list[str]]:
    """Return ``(text, marked_text, low_confidence_lines)`` for one page."""
    threshold = (
        settings.ocr_low_confidence if low_confidence is None else low_confidence
    )
    plain: list[str] = []
    marked: list[str] = []
    uncertain: list[str] = []
    for prediction in predictions:
        result = prediction.get("res", prediction)
        if not isinstance(result, dict):
            continue
        texts = result.get("rec_texts") or []
        scores = result.get("rec_scores") or []
        boxes = result.get("rec_boxes") or []
        cjk_page = is_cjk_page([text for text in texts if isinstance(text, str)])
        lines: list[_Line] = []
        for position, text in enumerate(texts):
            if not isinstance(text, str):
                continue
            text = clean_line(text.strip(), cjk_page=cjk_page)
            if not text:
                continue
            score = scores[position] if len(scores) == len(texts) else None
            lines.append(
                {
                    "text": text,
                    "score": score if isinstance(score, (int, float)) else None,
                    "box": _box(boxes[position]) if len(boxes) == len(texts) else None,
                }
            )
        for row in _group_rows(lines):
            plain.append("  ".join(line["text"] for line in row))
            marked.append("  ".join(_marked(line, threshold) for line in row))
            uncertain.extend(
                line["text"] for line in row if _uncertain(line, threshold)
            )
    return "\n".join(plain), "\n".join(marked), uncertain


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


def _ocr_device() -> str:
    """The device Paddle runs on; ``OCR_DEVICE`` overrides the detection."""
    if settings.ocr_device != "auto":
        return settings.ocr_device
    try:
        import paddle

        if paddle.device.is_compiled_with_cuda() and paddle.device.cuda.device_count():
            return "gpu"
    except Exception as exc:  # e.g. a CUDA build on a host without a driver
        logger.warning("GPU detection failed, OCR runs on the CPU: %s", exc)
    return "cpu"


def _get_ocr_pipeline(language: str) -> Any:
    global _ocr_pipeline, _ocr_language

    with _ocr_init_lock:
        if _ocr_pipeline is None or _ocr_language != language:
            try:
                from paddleocr import PaddleOCR
            except ImportError as exc:
                logger.error(
                    "PaddleOCR initialization failed: dependency unavailable language=%s",
                    language,
                )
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

            device = _ocr_device()
            logger.info(
                "PaddleOCR initialization started: language=%s device=%s",
                language,
                device,
            )
            initialized = time.perf_counter()
            try:
                _ocr_pipeline = PaddleOCR(
                    lang=language,
                    device=device,
                    engine="paddle",
                    use_doc_orientation_classify=False,
                    use_doc_unwarping=False,
                    use_textline_orientation=False,
                )
            except Exception:
                logger.exception(
                    "PaddleOCR initialization failed: language=%s", language
                )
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
) -> list[dict[str, Any]]:
    """Return the JSON-serializable prediction payloads for one page."""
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
        if isinstance(stored_payload.get("res"), dict):
            stored_payload["res"] = {
                key: value
                for key, value in stored_payload["res"].items()
                if key != "input_path"
            }
        raw_predictions.append(
            json.loads(json.dumps(stored_payload, ensure_ascii=False))
        )

    return raw_predictions


class PageTooLargeError(ValueError):
    """A page whose image would exceed ``PDF_MAX_PAGE_PIXELS``."""


def count_pages(pdf_path: Path) -> int:
    """How many pages ``render_page`` can draw."""
    import pypdfium2 as pdfium

    with _pdfium_lock:
        with pdfium.PdfDocument(str(pdf_path)) as document:
            return len(document)


def render_page(pdf_path: Path, page_index: int) -> Any:
    """Render one page as a PIL image; raise ``IndexError`` if it does not exist."""
    try:
        import pypdfium2 as pdfium
    except ImportError as exc:
        raise RuntimeError(
            "pypdfium2 is unavailable; install the OCR dependencies"
        ) from exc

    with _pdfium_lock:
        with pdfium.PdfDocument(str(pdf_path)) as document:
            if not 0 <= page_index < len(document):
                raise IndexError(page_index)
            page = document[page_index]
            width, height = page.get_size()
            # Checked before rendering: a tiny file can declare a huge page.
            # The renderer rounds each side up, so a hair-thin page still costs
            # its full height.
            columns = math.ceil(width * RENDER_SCALE)
            rows = math.ceil(height * RENDER_SCALE)
            if (
                max(columns, rows) > MAX_PAGE_SIDE_PIXELS
                or columns * rows > settings.pdf_max_page_pixels
            ):
                raise PageTooLargeError(
                    f"Page {page_index + 1} is too large to process"
                )
            # Copied so the image does not borrow PDFium memory.
            return page.render(scale=RENDER_SCALE).to_pil().copy()


def recognize_pdf_pages(
    pdf_path: Path,
    page_numbers: list[int],
    *,
    language: str = "fr",
    progress_callback: Callable[[int, int], None] | None = None,
) -> dict[int, OcrPageResult]:
    if not page_numbers:
        logger.debug("OCR called with no page numbers: pdf=%s", pdf_path.name)
        return {}

    logger.debug(
        "OCR starting: pdf=%s pages=%d language=%s",
        pdf_path.name,
        len(page_numbers),
        language,
    )
    logger.info(
        "PDF page OCR started: pdf=%s pages=%d language=%s",
        pdf_path.name,
        len(page_numbers),
        language,
    )
    pipeline = _get_ocr_pipeline(language)
    recognized: dict[int, OcrPageResult] = {}
    with TemporaryDirectory(prefix="pdf-ocr-") as temp_dir:
        with _pipeline_lock:
            for page_number in page_numbers:
                page_started = time.perf_counter()
                logger.info(
                    "PDF OCR page started: pdf=%s page=%d",
                    pdf_path.name,
                    page_number + 1,
                )
                image_path = Path(temp_dir) / f"page-{page_number + 1}.png"
                render_page(pdf_path, page_number).save(str(image_path))
                predictions = pipeline.predict(str(image_path))
                logger.debug(
                    "OCR page prediction received: pdf=%s page=%d predictions_type=%s",
                    pdf_path.name,
                    page_number + 1,
                    type(predictions).__name__,
                )
                raw_predictions = _recognized_ocr_data(predictions)
                text, marked_text, low_confidence = layout_text(raw_predictions)
                recognized[page_number] = {
                    "text": text,
                    "marked_text": marked_text,
                    "low_confidence": low_confidence,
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

    logger.info(
        "PDF page OCR completed: pdf=%s pages=%d", pdf_path.name, len(page_numbers)
    )
    logger.debug(
        "OCR result summary: pdf=%s pages=%d total_chars=%d",
        pdf_path.name,
        len(recognized),
        sum(len(page["text"]) for page in recognized.values()),
    )
    return recognized
