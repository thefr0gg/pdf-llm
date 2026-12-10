"""OCR fallback for PDF pages without embedded text."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Any


_ocr_pipeline: Any = None
_ocr_language: str | None = None
_ocr_init_lock = Lock()
_pipeline_lock = Lock()


def _get_ocr_pipeline(language: str) -> Any:
    global _ocr_pipeline, _ocr_language

    with _ocr_init_lock:
        if _ocr_pipeline is None or _ocr_language != language:
            try:
                from paddleocr import PaddleOCR
            except ImportError as exc:
                raise RuntimeError(
                    "PaddleOCR is unavailable; install the OCR dependencies"
                ) from exc

            _ocr_pipeline = PaddleOCR(
                lang=language,
                device="cpu",
                engine="paddle",
                use_doc_orientation_classify=False,
                use_doc_unwarping=False,
                use_textline_orientation=False,
            )
            _ocr_language = language

        return _ocr_pipeline


def _recognized_text(predictions: Any) -> str:
    lines: list[str] = []
    for prediction in predictions:
        payload = getattr(prediction, "json", prediction)
        if callable(payload):
            payload = payload()
        if isinstance(payload, str):
            payload = json.loads(payload)
        if not isinstance(payload, dict):
            continue

        result = payload.get("res", payload)
        if not isinstance(result, dict):
            continue
        lines.extend(
            text.strip()
            for text in result.get("rec_texts", [])
            if isinstance(text, str) and text.strip()
        )

    return "\n".join(lines)


def recognize_pdf_pages(
    pdf_path: Path,
    page_numbers: list[int],
    *,
    language: str = "en",
) -> dict[int, str]:
    if not page_numbers:
        return {}

    try:
        import pypdfium2 as pdfium
    except ImportError as exc:
        raise RuntimeError("pypdfium2 is unavailable; install the OCR dependencies") from exc

    pipeline = _get_ocr_pipeline(language)
    recognized: dict[int, str] = {}
    with TemporaryDirectory(prefix="pdf-ocr-") as temp_dir:
        with _pipeline_lock:
            with pdfium.PdfDocument(str(pdf_path)) as document:
                for page_number in page_numbers:
                    image_path = Path(temp_dir) / f"page-{page_number + 1}.png"
                    document[page_number].render(scale=200 / 72).to_pil().save(
                        str(image_path)
                    )
                    predictions = pipeline.predict(str(image_path))
                    recognized[page_number] = _recognized_text(predictions)

    return recognized