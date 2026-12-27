import json
from pathlib import Path
from threading import Lock

from backend.settings import settings


_config_lock = Lock()


DEFAULT_EXTRACTION_PROMPT = """Extract useful information from the following PDF text. Follow the required JSON response schema exactly and use key_values for useful details that do not fit another field.

PDF TEXT:
{text}"""


def _ocr_code(language: str) -> str:
    """PaddleOCR's name for Japanese; "japanese" was offered before."""
    return "japan" if language == "japanese" else language


def get_llm_config() -> dict:
    path = Path(settings.llm_config_path)
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                max_pdf_files_per_upload = int(data.get("max_pdf_files_per_upload", 10))
                if not 1 <= max_pdf_files_per_upload <= 100:
                    max_pdf_files_per_upload = 10
                return {
                    "model_path": str(data.get("model_path", settings.llm_model_path)),
                    "model_name": str(data.get("model_name", settings.llm_model_name)),
                    "max_memory_mb": int(
                        data.get("max_memory_mb", settings.llm_max_memory_mb)
                    ),
                    "ocr_language": _ocr_code(str(data.get("ocr_language", "fr"))),
                    "extraction_prompt": str(
                        data.get("extraction_prompt", DEFAULT_EXTRACTION_PROMPT)
                    ),
                    "max_pdf_files_per_upload": max_pdf_files_per_upload,
                }
        except (OSError, json.JSONDecodeError, ValueError, TypeError):
            pass

    return {
        "model_path": settings.llm_model_path,
        "model_name": settings.llm_model_name,
        "max_memory_mb": settings.llm_max_memory_mb,
        "ocr_language": "fr",
        "extraction_prompt": DEFAULT_EXTRACTION_PROMPT,
        "max_pdf_files_per_upload": 10,
    }


def set_llm_config(
    model_path: str,
    model_name: str,
    max_memory_mb: int,
    ocr_language: str = "fr",
    extraction_prompt: str = DEFAULT_EXTRACTION_PROMPT,
    max_pdf_files_per_upload: int = 10,
) -> dict:
    model_path = model_path.strip()
    model_name = model_name.strip()
    ocr_language = _ocr_code(ocr_language.strip().lower())
    extraction_prompt = extraction_prompt.strip()
    if not model_path:
        raise ValueError("Model path or Hugging Face repository is required")
    if not model_name:
        raise ValueError("Model name is required")
    if max_memory_mb < 256:
        raise ValueError("Maximum memory must be at least 256 MB")
    if not ocr_language:
        raise ValueError("OCR language is required")
    if not extraction_prompt:
        raise ValueError("Extraction prompt is required")
    if "{text}" not in extraction_prompt:
        raise ValueError("Extraction prompt must contain the {text} placeholder")
    if not 1 <= max_pdf_files_per_upload <= 100:
        raise ValueError("Maximum PDFs per upload must be between 1 and 100")

    config = {
        "model_path": model_path,
        "model_name": model_name,
        "max_memory_mb": max_memory_mb,
        "ocr_language": ocr_language,
        "extraction_prompt": extraction_prompt,
        "max_pdf_files_per_upload": max_pdf_files_per_upload,
    }
    path = Path(settings.llm_config_path)

    with _config_lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        temp_path = path.with_suffix(path.suffix + ".tmp")
        temp_path.write_text(json.dumps(config, indent=2), encoding="utf-8")
        temp_path.replace(path)

    return config
